import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { Server } from '@hocuspocus/server'
import { ensureDom } from './domGia.js'
import {
  TEN_HAM_CHUYEN_DOI,
  taoGhiDoc,
  taoTrangMoi,
  PHIEN_BAN_CHUYEN_DOI,
  TRUONG_THAY_DOI_SUA_META,
  kiemBundle,
  DANH_SACH_TRANG_THAI as DANH_SACH_TRANG_THAI_SERVER,
  TRAN_SEO_TITLE as TRAN_SEO_TITLE_SERVER,
  TRAN_SEO_MO_TA as TRAN_SEO_MO_TA_SERVER,
  TRAN_SEO_MANG as TRAN_SEO_MANG_SERVER,
  TRAN_SEO_MUC as TRAN_SEO_MUC_SERVER,
  TRAN_DICH_MANG as TRAN_DICH_MANG_SERVER,
  TRAN_DICH_MUC as TRAN_DICH_MUC_SERVER,
  DANG_TEN_DICH as DANG_TEN_DICH_SERVER,
  DANG_HEN_DANG as DANG_HEN_DANG_SERVER,
  henDangHopLe,
  TRAN_GHI_CHU_PHAT_HANH as TRAN_GHI_CHU_PHAT_HANH_SERVER,
  TRAN_TOM_TAT as TRAN_TOM_TAT_SERVER,
  TRAN_NHAN_MANG,
  TRAN_NHAN_MUC,
  NHAN_WIKI,
  TRAN_Q,
  type BoChuyenDoi,
} from './agentApi.js'
// Import XUYÊN dự án (server → app), CHỦ ĐÍCH, cùng tiền lệ `cauHinhCot.test.ts`:
// khoá đúng chỗ hai tầng kiểm dễ trôi lệch nhất. Test file không nằm trong
// rootDir build server (`tsconfig.build.json` loại `src/**/*.test.ts`) nên
// không phá ranh giới tầng lúc build.
//
// `@ts-expect-error` bên dưới: server dùng `moduleResolution: nodenext`, app
// dùng `bundler`; thêm đuôi `.js` để chiều nodenext thì kéo cả cây import của
// app vào chương trình server (1 dòng → ~40 lỗi). Xem cauHinhCot.test.ts.
import {
  DANH_SACH_TRANG_THAI_BAI,
  TRAN_SEO_TITLE,
  TRAN_SEO_DESCRIPTION,
  TRAN_SEO_MANG,
  TRAN_SEO_MUC,
  TRAN_DICH_MANG,
  TRAN_DICH_MUC,
  DANG_TEN_DICH,
  DANG_HEN_DANG,
  laHenDang,
  TRAN_GHI_CHU_PHAT_HANH,
  // @ts-expect-error — import chéo server → app, xem khối comment ngay trên
} from '../../src/collab/baiBlog'
import {
  TRAN_TOM_TAT,
  // @ts-expect-error — import chéo server → app, xem khối comment ở import baiBlog
} from '../../src/collab/tomTat'
import { buildApp } from './app.js'
import { taoExtensionsPersist } from './collab.js'
import { loadConfig } from './config.js'
import type { Db } from './db.js'
import { createKeyDb } from './keyAuth.js'

// Bundle chuyển đổi import ĐỘNG sau ensureDom() — import tĩnh bị hoist lên
// trước khi DOM giả kịp dựng. Vitest (vite) compile thẳng từ nguồn app.
let chuyenDoi: BoChuyenDoi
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

/**
 * Store dùng CHUNG cho Hocuspocus và fake Db — nếu mỗi bên một Map riêng
 * thì `fetchDocument`/`storeDocument` của fake Db không bao giờ được gọi (code
 * chết gây hiểu nhầm rằng persist đi qua Db). Route đọc và gate xác nhận
 * persist đều hỏi Db, nên hai bên BẮT BUỘC nhìn cùng một kho.
 *
 * `updatedAt` đi theo đồng hồ đếm tăng thay vì `Date.now()`: hai lượt ghi liền
 * nhau trong test rơi vào cùng một mili giây thật, làm gate "mốc phải mới hơn"
 * báo động giả.
 */
function taoStore() {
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
type Store = ReturnType<typeof taoStore>

/** Fake Db tối giản — cùng khuôn `fakeDb()` của publicLinks.test.ts, chỉ
 *  implement đúng method mà bearer middleware + route agent đụng tới.
 *  `timToanVanHong`: `fetchDocumentsUpdatedAt` ném — giả lập Postgres chết
 *  giữa lượt tìm toàn văn (F2, route `/search?noiDung=1`). */
function fakeDb(store: Store, hong: { timToanVanHong?: boolean } = {}) {
  const keys: { username: string; hash: string }[] = []
  // `chiAdmin` chặn `/api/agent/*` cho user thường — alice/bob là
  // fixture của NHÓM TEST NÀY (route agent), không phải test của chiAdmin, nên
  // mặc định CẢ HAI 'admin' để không kéo theo 403 không liên quan. Map cho
  // phép một ca cụ thể ghi đè xuống 'user' để tự khoá 403 của chiAdmin.
  const roles = new Map<string, 'admin' | 'user'>()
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
      if (hong.timToanVanHong === true) throw new Error('Postgres chết lúc tra updated_at gộp')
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
    /** `/api/health` gọi tới — nhóm test này kiểm cờ `agent` của health. */
    async ping() {
      return true
    },
    async docNguoiDung(id: string) {
      return { id, email: '', role: roles.get(id) ?? 'admin', taoLuc: new Date(), dangNhapCuoi: new Date() }
    },
  }
  return { db: db as unknown as Db, roles }
}

interface HongTuyChon {
  /** `store` của extension Database ném — giả lập Postgres chết lúc persist. */
  storeHong?: boolean
  /** `fetch` ném cho doc trang (không phải workspace) — giả lập lỗi DB giữa
   *  chừng ở bước ghi nội dung của POST /pages. */
  fetchTrangHong?: boolean
  /** `store` ném RIÊNG cho doc workspace — đối xứng với `fetchTrangHong`.
   *  `storeHong` bật cho MỌI doc nên append/content trả 503 ngay ở bước ghi
   *  nội dung, không bao giờ tới được nhánh fail-soft cập nhật `lienKet`;
   *  cờ này để ghi nội dung THÀNH CÔNG mà chỉ lượt ghi workspace thất bại. */
  storeWsHong?: boolean
  /** `fetchDocumentsUpdatedAt` ném — giả lập Postgres chết giữa lượt tìm toàn
   *  văn (F2, route `/search?noiDung=1`). Không đi qua `taoCollab`/Hocuspocus
   *  (đường tìm toàn văn hỏi thẳng Db, không mở direct connection) nên cờ này
   *  chỉ tác động tới `fakeDb`, khác ba cờ trên. */
  timToanVanHong?: boolean
  /** Chạy NGAY TRƯỚC khi Hocuspocus nạp một doc TRANG từ store (tức sau gate
   *  sớm của route, trước transact ghi). Dùng để chen một PATCH đổi nhãn vào
   *  đúng cửa sổ TOCTOU. Nhận tên doc để test tự lọc một-lần. */
  truocNapTrang?: (documentName: string) => Promise<void>
}

/** Hocuspocus THẬT (không listen — direct connection không cần cổng) trên
 *  store Map trong RAM: test đi đúng đường persist/fetch như production. */
function taoCollab(store: Store, hong: HongTuyChon = {}) {
  return new Server({
    // Cùng bộ extension (và luật bỏ qua store) như `createCollabServer`
    // (collab.ts) — đường thật nằm ở đó, harness không chép lại.
    extensions: taoExtensionsPersist({
      fetch: async (documentName) => {
        if (hong.fetchTrangHong === true && documentName.includes('/page:')) {
          throw new Error('Postgres chết lúc fetch doc trang')
        }
        if (hong.truocNapTrang !== undefined && documentName.includes('/page:')) {
          await hong.truocNapTrang(documentName)
        }
        return store.docs.get(documentName) ?? null
      },
      store: (documentName, state) => {
        if (hong.storeHong === true) throw new Error('Postgres chết lúc store')
        if (hong.storeWsHong === true && documentName.endsWith('/workspace')) {
          throw new Error('Postgres chết lúc store workspace')
        }
        store.ghi(documentName, state)
      },
    }),
  })
}

let dir: string
// `Server` (khác `Hocuspocus` trả về từ dungApp()) là thứ duy nhất cần dọn —
// giữ ở biến module để afterEach gọi destroy() được dù dungApp() chỉ trả ra
// đúng bốn thứ mà các test dùng.
let collabServer: Server | null = null

/**
 * Dựng app — CHÉP KHUÔN `taoApp()` của publicLinks.test.ts (fakeDb() +
 * config/xacMinhDangNhap giả + seed key qua createKeyDb, chính là insertApiKey/sha256Hex
 * bên trong keyAuth.ts), khác đúng MỘT chỗ: truyền thêm deps `agent` vào
 * buildApp.
 *
 * `khongCoBundle: true` giả lập bundle chuyển đổi không nạp được trên VPS —
 * `layChuyenDoi()` trả null và route phải trả 503 chứ không biến mất.
 */
async function dungApp(hong: HongTuyChon & { khongCoBundle?: boolean } = {}) {
  dir = mkdtempSync(join(tmpdir(), 'nt-agent-'))
  const store = taoStore()
  const { db, roles } = fakeDb(store, hong)
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
  })
  const server = taoCollab(store, hong)
  collabServer = server
  const app = buildApp({
    db,
    config,
    xacMinhDangNhap: ssoGia,
    agent: {
      collab: server.hocuspocus,
      db,
      layChuyenDoi: () => (hong.khongCoBundle === true ? null : chuyenDoi),
      // Chuỗi giả lập lỗi `kiemBundle` thật (index.ts) để test
      // xác nhận nó chảy nguyên vẹn tới thân 503 (`agentApi.ts`) và /api/health.
      layLyDoBundle: () => (hong.khongCoBundle === true ? 'bundle thiếu hàm: markdownToBlocks (giả lập test)' : null),
    },
    telegram: null,
  })
  const aliceKey = (await createKeyDb(db, 'alice', 'test', new Date())).key
  const bobKey = (await createKeyDb(db, 'bob', 'test', new Date())).key
  return {
    app,
    store,
    roles,
    db,
    hocuspocus: server.hocuspocus,
    coKeyAlice: { Authorization: `Bearer ${aliceKey}` },
    coKeyBob: { Authorization: `Bearer ${bobKey}` },
    keySai: { Authorization: `Bearer nk:alice:${'0'.repeat(64)}` },
  }
}

/** Helper dùng chung cho mọi describe: */
async function seedTrang(
  hocuspocus: Server['hocuspocus'], user: string,
  meta: Parameters<BoChuyenDoi['taoTrangUpdate']>[1],
) {
  const conn = await hocuspocus.openDirectConnection(`${user}/workspace`)
  await conn.transact((d) => {
    Y.applyUpdate(d, chuyenDoi.taoTrangUpdate(Y.encodeStateAsUpdate(d), meta))
  })
  await conn.disconnect()
}

/** Seed thẳng `Y.Map('categories')` — bundle chuyển đổi chưa có hàm tạo nhóm
 *  (route ghi nhóm không nằm trong phạm vi PR này), nên test tự dựng đúng
 *  khuôn `id → Y.Map{ name, order }` mà `docDanhSachNhom`/`listCategories`
 *  đọc (xem src/collab/workspace.ts:340-355). */
async function seedNhom(
  hocuspocus: Server['hocuspocus'], user: string,
  ds: { id: string; name: string; order: number }[],
) {
  const conn = await hocuspocus.openDirectConnection(`${user}/workspace`)
  await conn.transact((d) => {
    for (const nhom of ds) {
      const entry = new Y.Map<unknown>()
      entry.set('name', nhom.name)
      entry.set('order', nhom.order)
      d.getMap('categories').set(nhom.id, entry)
    }
  })
  await conn.disconnect()
}

it('TEN_HAM_CHUYEN_DOI: mọi tên trong mảng đều là hàm thật trên module nguồn', () => {
  // Chiều "mảng đủ tên so với interface BoChuyenDoi" đã có gate KIỂU riêng
  // (`ThieuTen`/`_phuDu` trong agentApi.ts, đỏ lúc biên dịch nếu thiếu tên).
  // Ca này kiểm chiều còn lại trên MODULE NGUỒN: mỗi tên trong mảng phải trỏ
  // tới một hàm thật sự được export, không so với literal chép cứng (literal
  // chép cứng thì sửa cả hai nơi cùng lúc vẫn xanh dù nguồn đã lệch).
  //
  // `chuyenDoi` ở file này là `src/agent/chuyenDoiHeadless` do vitest compile,
  // KHÔNG phải `server/agent-bundle/chuyenDoi.mjs` đã build. Chiều "bundle
  // build ra có lệch với nguồn không" là việc của scripts/smoke-agent-
  // conversion.mjs trong CI, ca này không phủ được.
  expect(
    TEN_HAM_CHUYEN_DOI.filter((t) => typeof (chuyenDoi as unknown as Record<string, unknown>)[t] !== 'function'),
  ).toEqual([])
})

// Guard nạp bundle chỉ soi TÊN hàm — bundle cũ đủ tên nhưng thiếu
// TRƯỜNG mới (vd `tomTat` trong `suaMetaUpdate`) vẫn qua, PATCH 200 mà GET
// không có trường. Bundle xuất thêm một hằng KHÔNG-PHẢI-HÀM để server đối chiếu.
describe('kiemBundle — guard nạp bundle', () => {
  it('module nguồn qua guard; PHIEN_BAN_CHUYEN_DOI của bundle khớp server', () => {
    expect(kiemBundle(chuyenDoi)).toBe(chuyenDoi)
    expect((chuyenDoi as unknown as Record<string, unknown>).PHIEN_BAN_CHUYEN_DOI).toBe(PHIEN_BAN_CHUYEN_DOI)
  })
  it('thiếu hàm → ném, nêu đúng tên thiếu', () => {
    const { docTextTuUpdate: _bo, ...thieu } = chuyenDoi as unknown as Record<string, unknown>
    void _bo
    expect(() => kiemBundle(thieu)).toThrow(/docTextTuUpdate/)
  })
  it('bundle CŨ (đủ hàm, không có PHIEN_BAN_CHUYEN_DOI) → ném; phiên bản lệch → ném nêu cả hai số', () => {
    const { PHIEN_BAN_CHUYEN_DOI: _bo, ...cu } = chuyenDoi as unknown as Record<string, unknown>
    void _bo
    expect(() => kiemBundle(cu)).toThrow(/PHIEN_BAN_CHUYEN_DOI/)
    const lech = { ...(chuyenDoi as unknown as Record<string, unknown>), PHIEN_BAN_CHUYEN_DOI: PHIEN_BAN_CHUYEN_DOI + 1 }
    expect(() => kiemBundle(lech)).toThrow(new RegExp(`${PHIEN_BAN_CHUYEN_DOI + 1}.*${PHIEN_BAN_CHUYEN_DOI}|${PHIEN_BAN_CHUYEN_DOI}.*${PHIEN_BAN_CHUYEN_DOI + 1}`))
    let thongDiep = ''
    try {
      kiemBundle(lech)
    } catch (e) {
      thongDiep = (e as Error).message
    }
    expect(thongDiep).toContain('npm run build:agent')
    expect(thongDiep).toContain('restart the server')
    expect(thongDiep).not.toContain('install-vps')
    expect(() => kiemBundle(null)).toThrow()
  })
  // `HOP_DONG` và `PHIEN_BAN_MONG_DOI` trong smoke là bản chép tay (script .mjs
  // chạy trên bundle đã build, trước khi server được build trên CI) — lệch nhau
  // thì không gì đỏ. Đọc nguồn script và đối chiếu; regex không khớp được
  // gì thì ca này cũng đỏ (mảng rỗng ≠ TEN_HAM_CHUYEN_DOI).
  it('scripts/smoke-agent-conversion.mjs: HOP_DONG khớp TEN_HAM_CHUYEN_DOI, PHIEN_BAN_MONG_DOI khớp server', () => {
    const smoke = readFileSync(new URL('../../scripts/smoke-agent-conversion.mjs', import.meta.url), 'utf-8')
    const khoi = /const HOP_DONG = \[([^\]]*)\]/.exec(smoke)?.[1] ?? ''
    const hopDong = [...khoi.matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1])
    expect([...hopDong].sort()).toEqual([...TEN_HAM_CHUYEN_DOI].sort())
    expect(Number(/const PHIEN_BAN_MONG_DOI = (\d+)/.exec(smoke)?.[1])).toBe(PHIEN_BAN_CHUYEN_DOI)
  })
  // `PHIEN_BAN_CHUYEN_DOI` chỉ ghim BẰNG NHAU (`pb !==
  // PHIEN_BAN_CHUYEN_DOI` ở kiemBundle), không có gì tự ép TĂNG số khi hợp
  // đồng đổi theo cách tên hàm không phản ánh — thêm một trường vào tham số
  // `thayDoi` của `suaMetaUpdate` (như `tomTat`) mà
  // quên tăng số thì một bundle CŨ (đủ hàm, đủ số, thiếu trường) vẫn qua guard
  // sạch. Snapshot mảng dưới CỐ Ý — sửa mảng này (thêm/bớt một trường) nghĩa
  // là ĐANG ĐỔI HỢP ĐỒNG, và phải tăng `PHIEN_BAN_CHUYEN_DOI` CÙNG LÚC.
  it('TRUONG_THAY_DOI_SUA_META: snapshot trường thayDoi của suaMetaUpdate — đổi mảng này = phải tăng PHIEN_BAN_CHUYEN_DOI', () => {
    expect([...TRUONG_THAY_DOI_SUA_META].sort()).toEqual(
      ['title', 'icon', 'trangThaiBai', 'seo', 'dichPhatHanh', 'ghiChuPhatHanh', 'tomTat', 'lienKet', 'nhan', 'henDang', 'ngonNguGoc'].sort(),
    )
  })
})

describe('GET /api/agent/pages + search', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let coKeyBob: Awaited<ReturnType<typeof dungApp>>['coKeyBob']
  let keySai: Awaited<ReturnType<typeof dungApp>>['keySai']
  let store: Awaited<ReturnType<typeof dungApp>>['store']
  let roles: Awaited<ReturnType<typeof dungApp>>['roles']

  beforeEach(async () => {
    ;({ app, hocuspocus, coKeyAlice, coKeyBob, keySai, store, roles } = await dungApp())
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  it('401 khi thiếu key', async () => {
    const res = await app.request('/api/agent/pages')
    expect(res.status).toBe(401)
  })

  it('workspace chưa từng tồn tại → danh sách rỗng', async () => {
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pages: [] })
  })

  // Đọc KHÔNG được ghi: đường cũ mở direct connection rồi `disconnect()`, mà
  // `disconnect()` luôn UPSERT một row (Hocuspocus không kiểm dirty). Với user
  // chưa từng có workspace doc, row rỗng đó lật tín hiệu `null` mà
  // `orphanGc.liveDocNames` dựa vào để BỎ QUA owner — sau đó mọi `page:*` cũ
  // hơn 30 ngày của họ đủ điều kiện `deleteDocumentWithSnapshots`.
  it('GET pages KHÔNG tạo row workspace rỗng — không lật tín hiệu của orphanGc', async () => {
    await app.request('/api/agent/pages', { headers: coKeyAlice })
    expect(store.docs.has('alice/workspace')).toBe(false)
  })

  it('GET pages/:id và search cũng không tạo row nào', async () => {
    await app.request('/api/agent/search?q=x', { headers: coKeyAlice })
    await app.request('/api/agent/pages/khong-co', { headers: coKeyAlice })
    expect([...store.docs.keys()]).toEqual([])
  })

  it('đọc KHÔNG bump updated_at của workspace đã có — không reset đồng hồ GC 30 ngày', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Một', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    const truoc = store.mocs.get('alice/workspace')
    await app.request('/api/agent/pages', { headers: coKeyAlice })
    await app.request('/api/agent/search?q=m', { headers: coKeyAlice })
    expect(store.mocs.get('alice/workspace')).toBe(truoc)
  })

  it('trả trang sống theo order, lọc trang đã xoá mềm, không lộ cauHinhCot/accent', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Một', order: 1, createdAt: '2026-08-23T00:00:00.000Z' })
    // `accent` phải là dạng hợp lệ ('#rrggbb'): `listPages` lọc chuỗi rác theo
    // regex trước khi tới `baoRa`, nên seed rác làm assertion "không lộ accent"
    // xanh rỗng ruột — thêm `accent` vào `baoRa` mà test vẫn không đỏ.
    await seedTrang(hocuspocus, 'alice', { id: 'p0', title: 'Không', order: 0, createdAt: '2026-08-23T00:00:00.000Z', cauHinhCot: '{"x":1}', accent: '#8a6d00' })
    await seedTrang(hocuspocus, 'alice', { id: 'p2', title: 'Rác', order: 2, createdAt: '2026-08-23T00:00:00.000Z', deletedAt: '2026-08-23T01:00:00.000Z' })
    const body = await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()
    expect(body.pages.map((p: { id: string }) => p.id)).toEqual(['p0', 'p1'])
    expect(body.pages[0]).not.toHaveProperty('cauHinhCot')
    expect(body.pages[0]).not.toHaveProperty('accent')
  })

  it('cách ly user: key bob thấy workspace CỦA BOB, không thấy trang alice', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Của alice', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    const body = await (await app.request('/api/agent/pages', { headers: coKeyBob })).json()
    expect(body.pages).toEqual([])
  })

  it('search không phân biệt hoa thường; q rỗng → 400', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Kế Hoạch Quý', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedTrang(hocuspocus, 'alice', { id: 'p2', title: 'Nhật ký', order: 1, createdAt: '2026-08-23T00:00:00.000Z' })
    const hit = await (await app.request('/api/agent/search?q=kế hoạch', { headers: coKeyAlice })).json()
    expect(hit.pages.map((p: { id: string }) => p.id)).toEqual(['p1'])
    expect((await app.request('/api/agent/search?q=', { headers: coKeyAlice })).status).toBe(400)
  })

  // `q=kế hoạch` ở ca trên vốn đã viết thường nên chỉ chứng minh được nửa phía
  // TIÊU ĐỀ: bỏ `toLowerCase()` ở phía QUERY mà test vẫn xanh. Ca này gõ hoa.
  it('search: query VIẾT HOA vẫn khớp tiêu đề viết thường', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'kế hoạch quý', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    const hit = await (await app.request('/api/agent/search?q=KẾ HOẠCH', { headers: coKeyAlice })).json()
    expect(hit.pages.map((p: { id: string }) => p.id)).toEqual(['p1'])
  })

  // Helper ghi nội dung trang qua direct connection — cùng đường với POST /pages.
  async function seedNoiDung(user: string, id: string, md: string) {
    const conn = await hocuspocus.openDirectConnection(`${user}/page:${id}`)
    await conn.transact((d) => {
      Y.applyUpdate(d, chuyenDoi.suaNoiDungUpdate(Y.encodeStateAsUpdate(d), chuyenDoi.markdownToBlocks(md), 'replace'))
    })
    await conn.disconnect()
  }

  it('search KHÔNG noiDung: hành vi cũ nguyên vẹn — có dấu, chỉ tiêu đề, KHÔNG có trường trich', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Kế Hoạch', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedTrang(hocuspocus, 'alice', { id: 'p2', title: 'Khác', order: 1, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedNoiDung('alice', 'p2', 'Nội dung nhắc kế hoạch.\n')
    const khongDau = await (await app.request('/api/agent/search?q=ke hoach', { headers: coKeyAlice })).json()
    expect(khongDau).toEqual({ pages: [] })
    const coDau = await (await app.request('/api/agent/search?q=kế hoạch', { headers: coKeyAlice })).json()
    expect(coDau).toEqual({
      pages: [{ id: 'p1', title: 'Kế Hoạch', order: 0, createdAt: '2026-08-23T00:00:00.000Z' }],
    })
    // noiDung khác '1' cũng là hành vi cũ.
    const noiDung0 = await (await app.request('/api/agent/search?q=kế hoạch&noiDung=0', { headers: coKeyAlice })).json()
    expect(noiDung0).toEqual(coDau)
  })

  it('search noiDung=1: khớp nội dung bỏ dấu, trả trich; khớp tiêu đề đứng trước, trich []', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Trang một', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedTrang(hocuspocus, 'alice', { id: 'p2', title: 'Kế hoạch đầu tư', order: 1, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedNoiDung('alice', 'p1', 'Đầu tư vàng.\n\n| A |\n| --- |\n| Đầu tư đất |\n')
    const res = await app.request('/api/agent/search?q=DAU TU&noiDung=1', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.pages.map((p: { id: string }) => p.id)).toEqual(['p2', 'p1'])
    expect(body.pages[0].trich).toEqual([])
    expect(body.pages[1].trich).toEqual(['Đầu tư vàng.', 'Đầu tư đất'])
    expect(body.pages[1].title).toBe('Trang một')
  })

  it('search noiDung=1: trang của bob không lộ cho alice', async () => {
    await seedTrang(hocuspocus, 'bob', { id: 'b1', title: 'x', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedNoiDung('bob', 'b1', 'bí mật của bob\n')
    const body = await (await app.request('/api/agent/search?q=bi mat&noiDung=1', { headers: coKeyAlice })).json()
    expect(body).toEqual({ pages: [] })
  })

  // Ca `q=DAU TU` ở test trên vốn đã KHÔNG dấu, nên đổi `normalizeForSearch(q)`
  // thành `q.toLowerCase()` vẫn cho cùng kết quả — mutant đó chết nhờ ca
  // `q=%CC%81` tình cờ, không phải nhờ ca nào phủ đúng chiều "query CÓ dấu
  // khớp nội dung KHÔNG dấu" mà tài liệu hứa.
  it('search noiDung=1: query CÓ dấu khớp nội dung KHÔNG dấu', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Trang', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedNoiDung('alice', 'p1', 'dau tu vang\n')
    const body = await (await app.request('/api/agent/search?q=Đầu Tư&noiDung=1', { headers: coKeyAlice })).json()
    expect(body.pages.map((p: { id: string }) => p.id)).toEqual(['p1'])
  })

  // Nhánh noiDung=1 chạm Postgres
  // ~2N lần mỗi request (N=số trang) qua `fetchDocumentsUpdatedAt`/`fetchDocument`
  // — một lỗi giữa chừng phải thoát ra như 503 JSON, không phải 500 text/plain
  // trần (server không có app.onError toàn cục, xem publicLinks.ts:319).
  it('search noiDung=1: fetchDocumentsUpdatedAt hỏng giữa lượt tìm → 503 store_failed, không phải 500 trần', async () => {
    // App mặc định của beforeEach không mô phỏng được lỗi này — dọn nó trước
    // khi dựng app riêng với `timToanVanHong`, tránh rò collabServer/dir cũ.
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
    const gaHong = await dungApp({ timToanVanHong: true })
    await seedTrang(gaHong.hocuspocus, 'alice', { id: 'p1', title: 'Trang', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    const res = await gaHong.app.request('/api/agent/search?q=x&noiDung=1', { headers: gaHong.coKeyAlice })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })
  })

  it('search: q dài hơn 200 ký tự → 400 ở CẢ hai nhánh; q toàn dấu (rỗng sau chuẩn hoá) → 400', async () => {
    const dai = 'a'.repeat(201)
    expect((await app.request(`/api/agent/search?q=${dai}`, { headers: coKeyAlice })).status).toBe(400)
    expect((await app.request(`/api/agent/search?q=${dai}&noiDung=1`, { headers: coKeyAlice })).status).toBe(400)
    expect((await app.request('/api/agent/search?q=%CC%81&noiDung=1', { headers: coKeyAlice })).status).toBe(400)
    expect((await app.request('/api/agent/search?q=&noiDung=1', { headers: coKeyAlice })).status).toBe(400)
  })

  // Chỉ test "vượt 1" thì đổi `>` thành `>=` vẫn xanh — trần siết thêm một đơn
  // vị, từ chối im lặng một query hợp lệ bằng mã 400 trông rất đúng luật (cùng
  // lý do đã ghi ở trần title/markdown).
  it('ĐÚNG biên được chấp nhận: q 200 ký tự → KHÔNG 400 ở cả hai nhánh', async () => {
    const vua = 'a'.repeat(200)
    expect((await app.request(`/api/agent/search?q=${vua}`, { headers: coKeyAlice })).status).toBe(200)
    expect((await app.request(`/api/agent/search?q=${vua}&noiDung=1`, { headers: coKeyAlice })).status).toBe(200)
  })

  it('search CÓ phân biệt dấu — "ke hoach" không khớp "Kế Hoạch"', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Kế Hoạch Quý', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    const hit = await (await app.request('/api/agent/search?q=ke hoach', { headers: coKeyAlice })).json()
    expect(hit.pages).toEqual([])
  })

  it('search lọc trang đã xoá mềm và cách ly theo user', async () => {
    await seedTrang(hocuspocus, 'alice', { id: 'p1', title: 'Báo cáo', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
    await seedTrang(hocuspocus, 'alice', { id: 'p2', title: 'Báo cáo cũ', order: 1, createdAt: '2026-08-23T00:00:00.000Z', deletedAt: '2026-08-23T01:00:00.000Z' })
    const hit = await (await app.request('/api/agent/search?q=báo cáo', { headers: coKeyAlice })).json()
    expect(hit.pages.map((p: { id: string }) => p.id)).toEqual(['p1'])
    const cuaBob = await (await app.request('/api/agent/search?q=báo cáo', { headers: coKeyBob })).json()
    expect(cuaBob.pages).toEqual([])
  })

  it('key SAI → 401 (không chỉ thiếu key)', async () => {
    expect((await app.request('/api/agent/pages', { headers: keySai })).status).toBe(401)
  })

  // `chiAdmin`: key hợp lệ nhưng role không phải admin vẫn phải
  // chặn — 403 nằm SAU bearer (401 đã có ca riêng ở trên), khác lỗi.
  it('key hợp lệ nhưng role user → 403 kèm thông điệp tiếng Việt', async () => {
    roles.set('alice', 'user')
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
  })
})

// Mỗi ca tự gọi dungApp() (không dùng beforeEach dùng chung) — vài ca cần cấu
// hình app khác nhau (khongCoBundle), gọi dungApp() hai lần trong cùng một ca
// sẽ ghi đè `collabServer` module-level và làm rò server đầu không được huỷ.
describe('GET /api/agent/categories', () => {
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  it('trả danh sách nhóm của workspace', async () => {
    const { app, hocuspocus, coKeyAlice } = await dungApp()
    await seedNhom(hocuspocus, 'alice', [{ id: 'c1', name: 'Blog', order: 0 }])
    const res = await app.request('/api/agent/categories', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ categories: [{ id: 'c1', name: 'Blog', order: 0 }] })
  })

  // Thứ tự là HỢP ĐỒNG đã công bố trong tài liệu API agent, dispatcher
  // dựa vào nó để chọn "nhóm đầu tiên trùng tên". Seed thứ tự chèn NGƯỢC với
  // `order` và một cặp `order` trùng — chèn theo `createCategory` thì hai thứ
  // tự đó luôn trùng khít nên ca sort sẽ xanh cả khi không sort gì.
  it('sort theo order rồi tie-break theo id, không theo thứ tự ghi vào doc', async () => {
    const { app, hocuspocus, coKeyAlice } = await dungApp()
    await seedNhom(hocuspocus, 'alice', [
      { id: 'c-cuoi', name: 'Cuối', order: 9 },
      { id: 'zz-trung', name: 'Trùng ghi trước', order: 2 },
      { id: 'aa-trung', name: 'Trùng ghi sau', order: 2 },
      { id: 'c-dau', name: 'Đầu', order: 0 },
    ])
    const res = await app.request('/api/agent/categories', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    const { categories } = (await res.json()) as { categories: { id: string; order: number }[] }
    expect(categories.map((n) => n.id)).toEqual(['c-dau', 'aa-trung', 'zz-trung', 'c-cuoi'])
    expect(categories.map((n) => n.order)).toEqual([0, 2, 2, 9])
  })

  it('thiếu key → 401', async () => {
    const { app } = await dungApp()
    const res = await app.request('/api/agent/categories')
    expect(res.status).toBe(401)
  })

  it('workspace chưa từng tồn tại → danh sách rỗng (không phải lỗi)', async () => {
    const { app, coKeyAlice } = await dungApp()
    const res = await app.request('/api/agent/categories', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ categories: [] })
  })

  it('bundle chưa nạp → 503 agent_unavailable, KHÔNG 404', async () => {
    const { app, coKeyAlice } = await dungApp({ khongCoBundle: true })
    const res = await app.request('/api/agent/categories', { headers: coKeyAlice })
    expect(res.status).toBe(503)
    // Thân 503 mang `lyDo` của `kiemBundle` (index.ts) nguyên
    // vẹn, để MCP phân biệt "còn đang nạp" (lyDo null) với "hỏng, cần
    // build lại bundle" (lyDo có chữ) — xem mcp/server.ts.
    expect(await res.json()).toEqual({ error: 'agent_unavailable', lyDo: 'bundle thiếu hàm: markdownToBlocks (giả lập test)' })
  })

  // Đọc KHÔNG được mở direct connection — xem chú thích docUpdate() trong
  // agentApi.ts: disconnect() luôn UPSERT một row dù chỉ đọc, lật tín hiệu
  // orphanGc.liveDocNames và reset đồng hồ GC 30 ngày.
  it('GET categories KHÔNG tạo row workspace rỗng — không lật tín hiệu của orphanGc', async () => {
    const { app, coKeyAlice, store } = await dungApp()
    await app.request('/api/agent/categories', { headers: coKeyAlice })
    expect(store.docs.has('alice/workspace')).toBe(false)
  })

  it('đọc KHÔNG bump updated_at của workspace đã có — không reset đồng hồ GC 30 ngày', async () => {
    const { app, hocuspocus, coKeyAlice, store } = await dungApp()
    await seedNhom(hocuspocus, 'alice', [{ id: 'c1', name: 'Blog', order: 0 }])
    const truoc = store.mocs.get('alice/workspace')
    await app.request('/api/agent/categories', { headers: coKeyAlice })
    expect(store.mocs.get('alice/workspace')).toBe(truoc)
  })

  it('cách ly user: key bob thấy workspace CỦA BOB, không thấy nhóm của alice', async () => {
    const { app, hocuspocus, coKeyBob } = await dungApp()
    await seedNhom(hocuspocus, 'alice', [{ id: 'c1', name: 'Blog', order: 0 }])
    const res = await app.request('/api/agent/categories', { headers: coKeyBob })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ categories: [] })
  })
})

describe('POST /api/agent/pages + GET /api/agent/pages/:id', () => {
  it('taoTrangMoi creates a child page with content then meta', async () => {
    const { app, db, hocuspocus, coKeyAlice } = await dungApp()
    const cha = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Cha', markdown: 'cha' }),
    })
    const { id: chaId } = (await cha.json()) as { id: string }
    const kq = await taoTrangMoi(taoGhiDoc(hocuspocus, db), chuyenDoi, 'alice', {
      title: 'Con', parentId: chaId, blocks: chuyenDoi.markdownToBlocks('## Con\n\nNội dung con'),
    })
    expect('id' in kq).toBe(true)
    const doc = await app.request(`/api/agent/pages/${(kq as { id: string }).id}`, { headers: coKeyAlice })
    const trang = (await doc.json()) as { markdown: string; meta: { title: string; parentId?: string; nhan?: string[] } }
    expect(trang.markdown).toContain('Nội dung con')
    expect(trang.meta.title).toBe('Con')
    expect(trang.meta.parentId).toBe(chaId)
    expect(trang.meta.nhan).toBeUndefined()
  })

  it('taoTrangMoi with a parent that is gone answers cha_khong_ton_tai', async () => {
    const { db, hocuspocus } = await dungApp()
    const kq = await taoTrangMoi(taoGhiDoc(hocuspocus, db), chuyenDoi, 'alice', {
      title: 'Con', parentId: 'khong-co', blocks: null,
    })
    expect(kq).toEqual({ loi: 'cha_khong_ton_tai' })
  })

  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let coKeyBob: Awaited<ReturnType<typeof dungApp>>['coKeyBob']

  beforeEach(async () => {
    ;({ app, hocuspocus, coKeyAlice, coKeyBob } = await dungApp())
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const taoBody = (them: object = {}) => ({
    method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Trang mới', ...them }),
  })

  it('tạo trang gốc kèm markdown → 201, GET trả lại meta + markdown', async () => {
    const res = await app.request('/api/agent/pages', taoBody({ markdown: '# Xin chào\n\nNội dung.', icon: '🤖' }))
    expect(res.status).toBe(201)
    const { id } = await res.json()
    const doc = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(doc.meta).toMatchObject({ id, title: 'Trang mới', icon: '🤖', order: 0 })
    expect(doc.markdown).toContain('# Xin chào')
  })

  it('GET trả @trang dạng [Tên trang đích](?page=<id>) — tra tên từ workspace, không phải "Trang đã xoá"', async () => {
    const dich = await (await app.request('/api/agent/pages', taoBody({ title: 'Trang Đích' }))).json()
    const nguon = await (
      await app.request('/api/agent/pages', taoBody({ title: 'Nguồn', markdown: `Xem [x](?page=${dich.id}) nhé.` }))
    ).json()
    const doc = await (await app.request(`/api/agent/pages/${nguon.id}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toBe(`Xem [Trang Đích](?page=${dich.id}) nhé.\n`)
    expect(doc.matMat).toEqual([])
  })

  it('tạo trang con: order đếm theo anh em cùng cha', async () => {
    const { id: cha } = await (await app.request('/api/agent/pages', taoBody({ title: 'Cha' }))).json()
    await app.request('/api/agent/pages', taoBody({ title: 'Con 1', parentId: cha }))
    const res = await app.request('/api/agent/pages', taoBody({ title: 'Con 2', parentId: cha }))
    const { id } = await res.json()
    const { pages } = await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()
    const con2 = pages.find((p: { id: string }) => p.id === id)
    expect(con2).toMatchObject({ parentId: cha, order: 1 })
  })

  // Ở ca trên, số trang GỐC tình cờ bằng số anh em cùng cha (đều 1) nên đổi
  // `p.parentId === parentId` thành `p.parentId === undefined` vẫn xanh. Ở đây
  // hai công thức tách nhau: 2 trang gốc, nhưng con đầu tiên phải có order 0.
  it('order của con KHÔNG đếm theo số trang gốc', async () => {
    const { id: cha } = await (await app.request('/api/agent/pages', taoBody({ title: 'Gốc 1' }))).json()
    await app.request('/api/agent/pages', taoBody({ title: 'Gốc 2' }))
    const { id } = await (await app.request('/api/agent/pages', taoBody({ title: 'Con', parentId: cha }))).json()
    const { pages } = await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()
    expect(pages.find((p: { id: string }) => p.id === id)).toMatchObject({ order: 0 })
  })

  it('parentId trỏ trang đã xoá mềm → 404', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'rac', title: 'Đã xoá', order: 0,
      createdAt: '2026-08-23T00:00:00.000Z', deletedAt: '2026-08-23T01:00:00.000Z',
    })
    expect((await app.request('/api/agent/pages', taoBody({ parentId: 'rac' }))).status).toBe(404)
  })

  it('parentId không tồn tại → 404 và KHÔNG để lại meta rác', async () => {
    const res = await app.request('/api/agent/pages', taoBody({ parentId: 'khong-co' }))
    expect(res.status).toBe(404)
    const { pages } = await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()
    expect(pages).toEqual([])
  })

  it('validate: title rỗng/quá 200 ký tự → 400; markdown quá 1 MB → 413; layout lạ → 400', async () => {
    expect((await app.request('/api/agent/pages', taoBody({ title: '' }))).status).toBe(400)
    expect((await app.request('/api/agent/pages', taoBody({ title: 'a'.repeat(201) }))).status).toBe(400)
    expect((await app.request('/api/agent/pages', taoBody({ markdown: 'a'.repeat(1024 * 1024 + 1) }))).status).toBe(413)
    expect((await app.request('/api/agent/pages', taoBody({ layout: 'bay' }))).status).toBe(400)
  })

  // Chỉ test "vượt 1" thì đổi `>` thành `>=` vẫn xanh — trần siết chặt thêm một
  // đơn vị, từ chối im lặng dữ liệu hợp lệ với mã 400/413 trông rất đúng luật.
  it('ĐÚNG biên được chấp nhận: title 200 ký tự, markdown đúng 1 MiB', async () => {
    expect((await app.request('/api/agent/pages', taoBody({ title: 'a'.repeat(200) }))).status).toBe(201)
    expect((await app.request('/api/agent/pages', taoBody({ markdown: 'a'.repeat(1024 * 1024) }))).status).toBe(201)
  })

  // Trần đo bằng BYTE. Fixture ASCII làm `Buffer.byteLength` và `.length` không
  // phân biệt được, nên đổi sang `.length` vẫn xanh — mà đây là app tiếng Việt:
  // trần thật sẽ âm thầm nới lên ~3 MB.
  it('trần markdown tính theo BYTE: tiếng Việt dưới 1 MiB ký tự nhưng trên 1 MiB byte → 413', async () => {
    const md = 'ế'.repeat(600 * 1024)
    expect(md.length).toBeLessThan(1024 * 1024)
    expect(Buffer.byteLength(md, 'utf8')).toBeGreaterThan(1024 * 1024)
    expect((await app.request('/api/agent/pages', taoBody({ markdown: md }))).status).toBe(413)
  })

  it('layout "doc" được ghi và đọc lại đúng; thiếu layout = note (vắng mặt)', async () => {
    const { id } = await (await app.request('/api/agent/pages', taoBody({ layout: 'doc' }))).json()
    const doc = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(doc.meta.layout).toBe('doc')
    const { id: id2 } = await (await app.request('/api/agent/pages', taoBody({ title: 'Ghi chú' }))).json()
    const doc2 = await (await app.request(`/api/agent/pages/${id2}`, { headers: coKeyAlice })).json()
    expect(doc2.meta).not.toHaveProperty('layout')
  })

  it('icon/categoryId quá dài → 400 (dữ liệu bền, tombstone CRDT không thu hồi được)', async () => {
    expect((await app.request('/api/agent/pages', taoBody({ icon: 'x'.repeat(17) }))).status).toBe(400)
    expect((await app.request('/api/agent/pages', taoBody({ categoryId: 'x'.repeat(65) }))).status).toBe(400)
    expect((await app.request('/api/agent/pages', taoBody({ icon: '🤖', categoryId: 'x'.repeat(64) }))).status).toBe(201)
  })

  it('sai kiểu field → 400', async () => {
    for (const them of [{ title: 123 }, { icon: 5 }, { parentId: [] }, { categoryId: {} }, { markdown: 42 }]) {
      expect((await app.request('/api/agent/pages', taoBody(them))).status).toBe(400)
    }
  })

  it('GET trang chưa có nội dung → markdown rỗng; GET trang lạ/của user khác → 404', async () => {
    const { id } = await (await app.request('/api/agent/pages', taoBody())).json()
    const doc = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toBe('')
    expect((await app.request('/api/agent/pages/khong-co', { headers: coKeyAlice })).status).toBe(404)
    expect((await app.request(`/api/agent/pages/${id}`, { headers: coKeyBob })).status).toBe(404)
  })
})

describe('chỉ mục liên kết (lienKet) và /backlinks', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let coKeyBob: Awaited<ReturnType<typeof dungApp>>['coKeyBob']
  let store: Awaited<ReturnType<typeof dungApp>>['store']
  beforeEach(async () => { ;({ app, coKeyAlice, coKeyBob, store } = await dungApp()) })
  afterEach(async () => {
    await collabServer?.destroy(); collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })
  const taoBody = (them: object = {}) => ({
    method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Trang mới', ...them }),
  })
  const docMeta = async (id: string) =>
    (await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()).meta
  const suaTrang = (id: string, cheDo: 'append' | 'content', markdown: string) =>
    app.request(`/api/agent/pages/${id}/${cheDo}`, {
      method: cheDo === 'append' ? 'POST' : 'PUT',
      headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown }),
    })
  /** Tổng clock theo state vector của `alice/workspace` — đại lượng CHỈ tăng
   *  khi có Y-op THẬT được áp vào doc (khác với "có gọi ghiDoc hay không": kể
   *  cả khi transact chạy nhưng không `Y.applyUpdate` gì, đại lượng này đứng
   *  yên). Dùng để phân biệt "route có ghi lại workspace" với "route có SINH
   *  UPDATE trên workspace" — chỉ đại lượng thứ hai là thứ guard phải giữ ở 0
   *  khi tập link không đổi. */
  const dongHoWs = () => {
    const d = new Y.Doc()
    Y.applyUpdate(d, store.docs.get('alice/workspace')!)
    let n = 0
    for (const clock of Y.decodeStateVector(Y.encodeStateVector(d)).values()) n += clock
    return n
  }

  it('POST có markdown trỏ ?page= → meta.lienKet ghi ngay; trang không link → vắng field', async () => {
    const dich = await (await app.request('/api/agent/pages', taoBody({ title: 'Đích' }))).json()
    const nguon = await (await app.request('/api/agent/pages',
      taoBody({ title: 'Nguồn', markdown: `Xem [x](?page=${dich.id}) và [x](?page=${dich.id}).` }))).json()
    expect((await docMeta(nguon.id)).lienKet).toEqual([dich.id])
    expect((await docMeta(dich.id)).lienKet).toBeUndefined()
  })

  it('append thêm link → lienKet cộng; PUT content bỏ link → lienKet biến mất', async () => {
    const a = await (await app.request('/api/agent/pages', taoBody({ title: 'A' }))).json()
    const b = await (await app.request('/api/agent/pages', taoBody({ title: 'B' }))).json()
    // Nhãn `wiki`: ca này đo chỉ mục lienKet, không đo gate sở hữu — PUT
    // content bên dưới cần trang nguồn qua được guard mới.
    const nguon = await (await app.request('/api/agent/pages',
      taoBody({ title: 'N', markdown: `[a](?page=${a.id})`, nhan: ['wiki'] }))).json()
    const resAppend = await suaTrang(nguon.id, 'append', `[b](?page=${b.id})`)
    expect(resAppend.status).toBe(200)
    expect((await docMeta(nguon.id)).lienKet).toEqual([a.id, b.id])
    const resContent = await suaTrang(nguon.id, 'content', 'không còn link')
    expect(resContent.status).toBe(200)
    expect((await docMeta(nguon.id)).lienKet).toBeUndefined()
  })

  // Guard "tập link không đổi thì không ghi lại workspace" cần ca riêng — ba
  // ca trên đều đi qua nhánh CÓ thay đổi, xoá guard thì cả ba vẫn xanh. Ca này đo thẳng
  // ĐẠI LƯỢNG CRDT (clock của state vector) thay vì suy luận qua meta, nên bắt được cả
  // hai lớp guard (bỏ qua hẳn `ghiDoc` ở ngoài, VÀ guard trong transact).
  it('append không đổi tập link → KHÔNG sinh update nào trên workspace doc', async () => {
    const a = await (await app.request('/api/agent/pages', taoBody({ title: 'A' }))).json()
    const b = await (await app.request('/api/agent/pages', taoBody({ title: 'B' }))).json()
    const nguon = await (await app.request('/api/agent/pages', taoBody({ title: 'N', markdown: `[a](?page=${a.id})` }))).json()

    const truoc = dongHoWs()
    // Nhắc lại đúng link cũ — tập link (Set) không đổi dù nội dung trang có
    // thêm chữ, nên route KHÔNG được đụng tới workspace doc.
    const resKhongDoi = await suaTrang(nguon.id, 'append', `nhắc lại [a](?page=${a.id})`)
    expect(resKhongDoi.status).toBe(200)
    expect(dongHoWs() - truoc).toBe(0)

    // Đối chứng BẮT BUỘC: cùng route, nhưng tập link thật sự đổi → phải sinh
    // update trên workspace doc. Không có ca này thì "đếm luôn bằng 0" (bug
    // route không bao giờ ghi được lienKet) cũng làm ca trên xanh.
    const resDoi = await suaTrang(nguon.id, 'append', `[b](?page=${b.id})`)
    expect(resDoi.status).toBe(200)
    expect(dongHoWs() - truoc).toBeGreaterThan(0)
  })

  it('GET /backlinks trả trang sống nhắc tới id; 404 trang lạ/của user khác', async () => {
    const dich = await (await app.request('/api/agent/pages', taoBody({ title: 'Đích' }))).json()
    const n1 = await (await app.request('/api/agent/pages', taoBody({ title: 'N1', markdown: `[x](?page=${dich.id})` }))).json()
    await app.request('/api/agent/pages', taoBody({ title: 'N2', markdown: 'không link' }))
    const res = await app.request(`/api/agent/pages/${dich.id}/backlinks`, { headers: coKeyAlice })
    expect(res.status).toBe(200)
    const { pages } = await res.json()
    expect(pages.map((p: { id: string }) => p.id)).toEqual([n1.id])
    expect(pages[0]).not.toHaveProperty('cauHinhCot')
    expect((await app.request('/api/agent/pages/khong-co/backlinks', { headers: coKeyAlice })).status).toBe(404)
    expect((await app.request(`/api/agent/pages/${dich.id}/backlinks`, { headers: coKeyBob })).status).toBe(404)
  })

  // Trang tự trỏ chính nó không được hiện trong
  // backlink của chính nó. Lọc ở tầng HIỂN THỊ (route), giống `backlinksCua`
  // bên app: `meta.lienKet` vẫn giữ nguyên id của chính trang đó.
  it('GET /backlinks: bỏ chính trang đó khi nó tự trỏ mình, meta.lienKet vẫn giữ id đó', async () => {
    const dich = await (await app.request('/api/agent/pages', taoBody({ title: 'Đích' }))).json()
    // Trang tự trỏ mình: markdown của `dich` chứa link tới chính `dich.id`.
    expect((await suaTrang(dich.id, 'append', `tự nhắc [x](?page=${dich.id})`)).status).toBe(200)
    const n1 = await (await app.request('/api/agent/pages',
      taoBody({ title: 'N1', markdown: `[x](?page=${dich.id})` }))).json()

    const { pages } = await (await app.request(`/api/agent/pages/${dich.id}/backlinks`, { headers: coKeyAlice })).json()

    expect(pages.map((p: { id: string }) => p.id)).toEqual([n1.id])
    // Dữ liệu KHÔNG đổi — chỉ tầng hiển thị lọc.
    expect((await docMeta(dich.id)).lienKet).toEqual([dich.id])
  })
})

/** Chép từ src/agent/chuyenDoiHeadless.test.ts — dùng bản `Y` của SERVER (khác
 *  bản `Y` bên bundle chuyển đổi), trùng lặp giữa hai file test là chấp nhận
 *  được vì hai project vitest không được phép share object Y.* qua ranh giới. */
function timXmlTextDauServer(node: Y.XmlFragment | Y.XmlElement): Y.XmlText | null {
  for (let i = 0; i < node.length; i++) {
    const con = node.get(i)
    if (con instanceof Y.XmlText) return con
    if (con instanceof Y.XmlElement) {
      const sau = timXmlTextDauServer(con)
      if (sau !== null) return sau
    }
  }
  return null
}

describe('append / replace / PATCH meta', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let coKeyBob: Awaited<ReturnType<typeof dungApp>>['coKeyBob']

  beforeEach(async () => {
    ;({ app, hocuspocus, coKeyAlice, coKeyBob } = await dungApp())
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const suaBody = (markdown: string, method = 'POST') => ({
    method, headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify({ markdown }),
  })

  /** Mặc định gắn nhãn `wiki` để các ca PUT dưới đây đi qua guard sở hữu;
   *  ca nào cần trang "của người" thì truyền `[]`. */
  async function taoTrangCoNoiDung(markdown: string, nhan: string[] = ['wiki']): Promise<string> {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown, ...(nhan.length > 0 ? { nhan } : {}) }),
    })
    return (await res.json()).id
  }

  it('append nối vào cuối, nội dung cũ còn nguyên', async () => {
    const id = await taoTrangCoNoiDung('Đoạn một')
    const res = await app.request(`/api/agent/pages/${id}/append`, suaBody('Đoạn hai'))
    expect(res.status).toBe(200)
    const { markdown } = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(markdown.indexOf('Đoạn một')).toBeGreaterThanOrEqual(0)
    expect(markdown.indexOf('Đoạn hai')).toBeGreaterThan(markdown.indexOf('Đoạn một'))
  })

  it('append sống chung với sửa đổi song song qua kết nối khác', async () => {
    const id = await taoTrangCoNoiDung('Đoạn một')
    // Giả lập user sửa qua một direct connection khác (đại diện client sync)
    const conn = await hocuspocus.openDirectConnection(`alice/page:${id}`)
    await conn.transact((d) => {
      const text = timXmlTextDauServer(d.getXmlFragment('document-store'))
      text!.insert(text!.length, ' — user chèn')
    })
    await conn.disconnect()
    await app.request(`/api/agent/pages/${id}/append`, suaBody('Đoạn hai'))
    const { markdown } = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(markdown).toContain('user chèn')
    expect(markdown).toContain('Đoạn hai')
  })

  it('PUT content thay toàn bộ', async () => {
    const id = await taoTrangCoNoiDung('Nội dung cũ')
    await app.request(`/api/agent/pages/${id}/content`, suaBody('Nội dung mới', 'PUT'))
    const { markdown } = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(markdown).toContain('Nội dung mới')
    expect(markdown).not.toContain('Nội dung cũ')
  })

  it('PATCH đổi title giữ icon; icon:null gỡ icon; body rỗng → 400', async () => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Cũ', icon: '📄' }),
    })
    const { id } = await res.json()
    const patch = (body: object) => app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    await patch({ title: 'Mới' })
    let meta = (await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()).meta
    expect(meta).toMatchObject({ title: 'Mới', icon: '📄' })
    await patch({ icon: null })
    meta = (await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()).meta
    expect(meta.icon).toBeUndefined()
    expect((await patch({})).status).toBe(400)
  })

  it('PATCH tomTat lên trang KHÔNG nhãn wiki → 200 (metadata chỉ mục, không qua gate sở hữu)', async () => {
    const id = await taoTrangCoNoiDung('Của người.', [])
    const res = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ tomTat: 'Ghi chú cá nhân về X.' }),
    })
    expect(res.status).toBe(200)
    const { meta, markdown } = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(meta.tomTat).toBe('Ghi chú cá nhân về X.')
    expect(meta.nhan).toBeUndefined()
    expect(markdown).toContain('Của người.') // không đụng nội dung
  })

  it('trang không tồn tại → 404 cho cả ba route', async () => {
    expect((await app.request('/api/agent/pages/x/append', suaBody('a'))).status).toBe(404)
    expect((await app.request('/api/agent/pages/x/content', suaBody('a', 'PUT'))).status).toBe(404)
    expect((await app.request('/api/agent/pages/x', {
      method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'a' }),
    })).status).toBe(404)
  })

  // Khoá: key user A gọi trang user B → 404. Bản trên chỉ
  // phủ GET, ba ca dưới phủ nốt route GHI (append/PUT content/PATCH) với
  // trang THẬT của alice (khác `/x` không tồn tại) để chắc lý do 404 là
  // cách ly workspace theo username, không phải trùng hợp "id lạ".
  it('cách ly key: bob gọi append/PUT content/PATCH lên trang của alice → 404, nội dung/meta alice không suy suyển', async () => {
    const id = await taoTrangCoNoiDung('Đoạn gốc')
    const bobSuaBody = (markdown: string, method = 'POST') => ({
      method, headers: { ...coKeyBob, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown }),
    })
    expect((await app.request(`/api/agent/pages/${id}/append`, bobSuaBody('Chèn của bob'))).status).toBe(404)
    expect((await app.request(`/api/agent/pages/${id}/content`, bobSuaBody('Đè của bob', 'PUT'))).status).toBe(404)
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: { ...coKeyBob, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Đổi bởi bob' }),
    })).status).toBe(404)
    const doc = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toContain('Đoạn gốc')
    expect(doc.markdown).not.toContain('bob')
    expect(doc.meta.title).toBe('Trang')
  })

  it('append/PUT content quá 1 MB → 413', async () => {
    const id = await taoTrangCoNoiDung('Đoạn một')
    const qua1MB = 'a'.repeat(1024 * 1024 + 1)
    expect((await app.request(`/api/agent/pages/${id}/append`, suaBody(qua1MB))).status).toBe(413)
    expect((await app.request(`/api/agent/pages/${id}/content`, suaBody(qua1MB, 'PUT'))).status).toBe(413)
  })

  it('append/PUT content đúng 1 MiB vẫn được chấp nhận', async () => {
    const id = await taoTrangCoNoiDung('Đoạn một')
    const dung1MB = 'a'.repeat(1024 * 1024)
    expect((await app.request(`/api/agent/pages/${id}/append`, suaBody(dung1MB))).status).toBe(200)
  })

  it('append/PUT content: markdown tiếng Việt vượt 1 MiB BYTE → 413', async () => {
    const id = await taoTrangCoNoiDung('Đoạn một')
    const md = 'ế'.repeat(600 * 1024)
    expect((await app.request(`/api/agent/pages/${id}/append`, suaBody(md))).status).toBe(413)
    expect((await app.request(`/api/agent/pages/${id}/content`, suaBody(md, 'PUT'))).status).toBe(413)
  })

  // `markdownToBlocks('')` trả đúng MỘT paragraph rỗng chứ không phải mảng
  // rỗng, nên không nhánh validate nào chặn: một template phía agent render
  // rỗng vì biến undefined sẽ xoá sạch trang và nhận về `200 {}`.
  it('markdown rỗng/toàn khoảng trắng → 400, KHÔNG xoá trang, KHÔNG bồi block trắng', async () => {
    const id = await taoTrangCoNoiDung('Đoạn gốc')
    for (const md of ['', '   ', '\n\n']) {
      expect((await app.request(`/api/agent/pages/${id}/content`, suaBody(md, 'PUT'))).status).toBe(400)
      expect((await app.request(`/api/agent/pages/${id}/append`, suaBody(md))).status).toBe(400)
    }
    const { markdown } = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(markdown).toContain('Đoạn gốc')
  })

  it('PATCH validate title rỗng/quá dài/sai kiểu icon → 400', async () => {
    const { id } = await (await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Gốc' }),
    })).json()
    const patch = (body: object) => app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    expect((await patch({ title: '' })).status).toBe(400)
    expect((await patch({ title: 'a'.repeat(201) })).status).toBe(400)
    expect((await patch({ icon: 123 })).status).toBe(400)
    expect((await patch({ icon: 'x'.repeat(17) })).status).toBe(400)
    expect((await patch({ title: 'a'.repeat(200) })).status).toBe(200)
  })
})

describe('cảnh báo mất mát của vòng đọc-ghi (matMat + gate 409)', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']

  beforeEach(async () => {
    ;({ app, coKeyAlice } = await dungApp())
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  /** Nhãn `wiki` mặc định: describe này đo gate MẤT MÁT, không đo gate sở
   *  hữu (describe riêng bên dưới), nên mọi trang ở đây là trang agent quản. */
  const tao = async (markdown: string, nhan: string[] = ['wiki']) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown, ...(nhan.length > 0 ? { nhan } : {}) }),
    })
    return (await res.json()).id as string
  }
  const put = (id: string, body: object) => app.request(`/api/agent/pages/${id}/content`, {
    method: 'PUT', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

  const BANG_CONG_THUC = '| Khoản | Tiền |\n| --- | --- |\n| A | 100 |\n| Tổng | =SUM(B1:B2) |\n'

  it('trang thường: matMat rỗng và PUT đi qua bình thường', async () => {
    const id = await tao('Chỉ có chữ.')
    const doc = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(doc.matMat).toEqual([])
    expect((await put(id, { markdown: 'Chữ mới.' })).status).toBe(200)
  })

  it('trang có công thức: GET báo matMat, PUT bị chặn 409 và KHÔNG đụng nội dung', async () => {
    const id = await tao(BANG_CONG_THUC)
    const doc = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(doc.matMat).toContain('table:congThuc')
    const res = await put(id, { markdown: doc.markdown })
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error).toBe('lossy_overwrite')
    expect(body.matMat).toContain('table:congThuc')
    // Công thức vẫn còn: lượt PUT bị chặn không được phép ghi gì.
    const sau = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(sau.matMat).toContain('table:congThuc')
  })

  it('cờ chapNhanMatMat: true là đường thoát tường minh — PUT đi qua', async () => {
    const id = await tao(BANG_CONG_THUC)
    const res = await put(id, { markdown: 'Đè sạch.', chapNhanMatMat: true })
    expect(res.status).toBe(200)
    const sau = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(sau.markdown).toContain('Đè sạch.')
    expect(sau.matMat).toEqual([])
  })

  it('append KHÔNG bị gate chặn — nó không đọc lại nội dung cũ nên không phá gì', async () => {
    const id = await tao(BANG_CONG_THUC)
    const res = await app.request(`/api/agent/pages/${id}/append`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Ghi chú thêm.' }),
    })
    expect(res.status).toBe(200)
    const sau = await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
    expect(sau.matMat).toContain('table:congThuc')
    expect(sau.markdown).toContain('Ghi chú thêm.')
  })
})

describe('gate sở hữu theo nhãn wiki (PUT content → 403 khong_phai_trang_wiki)', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']

  // `hong` là object sống: `taoCollab` giữ tham chiếu nên test gán hook SAU
  // khi đã có `app` (hook cần gọi `app.request`).
  let hong: HongTuyChon
  beforeEach(async () => {
    hong = {}
    ;({ app, coKeyAlice } = await dungApp(hong))
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const tao = async (markdown: string, nhan?: string[]) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown, ...(nhan ? { nhan } : {}) }),
    })
    return (await res.json()).id as string
  }
  const put = (id: string, body: object) => app.request(`/api/agent/pages/${id}/content`, {
    method: 'PUT', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const doc = async (id: string) =>
    (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()

  const BANG_CONG_THUC = '| Khoản | Tiền |\n| --- | --- |\n| A | 100 |\n| Tổng | =SUM(B1:B2) |\n'

  it('trang không nhãn → 403 kèm nhan: [] và KHÔNG đụng nội dung', async () => {
    const id = await tao('Của người.')
    const res = await put(id, { markdown: 'Đè.' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'khong_phai_trang_wiki', nhan: [] })
    expect((await doc(id)).markdown).toContain('Của người.')
  })

  it('trang có nhãn khác nhưng không có wiki → 403, body mang nhãn hiện có để agent thấy', async () => {
    const id = await tao('Của người.', ['tai-lieu', 'kinh doanh'])
    const res = await put(id, { markdown: 'Đè.' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'khong_phai_trang_wiki', nhan: ['tai-lieu', 'kinh doanh'] })
  })

  // Ca này đo NHÃN CỦA TRANG viết hoa, KHÔNG đo vế `khoaNhan(NHAN_WIKI)`:
  // `NHAN_WIKI` vốn đã là chữ thường nên `khoaNhan(NHAN_WIKI)` và `NHAN_WIKI`
  // luôn bằng nhau — đổi implementation về `khoaNhan(n) === NHAN_WIKI` (đúng
  // lỗi cần bắt) thì ca này VẪN xanh. Vế kia được khoá bằng gate nguồn
  // ở cuối file, không phải ở đây.
  it('nhãn CỦA TRANG viết hoa vẫn tính là wiki (khoaNhan vế nhãn) → 200', async () => {
    const hoa = NHAN_WIKI.charAt(0).toUpperCase() + NHAN_WIKI.slice(1)
    expect(hoa).not.toBe(NHAN_WIKI)
    const id = await tao('Cũ.', [hoa])
    expect((await put(id, { markdown: 'Mới.' })).status).toBe(200)
    expect((await doc(id)).markdown).toContain('Mới.')
  })

  // Mỗi giá trị một `it` riêng, KHÔNG gộp: gộp thì assertion đầu đỏ là các
  // giá trị sau không chạy tới, phải sửa xong lỗi thứ nhất mới thấy lỗi thứ
  // hai. Mỗi ca còn tự chốt nội dung KHÔNG đổi — 403 phải chặn TRƯỚC lượt
  // ghi, không phải ghi xong rồi mới báo lỗi.
  it.each([
    ['chuỗi "true"', 'true'],
    ['số 1', 1],
    ['null', null],
  ])('chapNhanGhiDe kiểu %s không phải true → vẫn 403, trang không đổi', async (_ten, gia) => {
    const id = await tao('Của người.')
    expect((await put(id, { markdown: 'Đè.', chapNhanGhiDe: gia })).status).toBe(403)
    expect((await doc(id)).markdown).toContain('Của người.')
  })

  it('chapNhanGhiDe: true là đường thoát tường minh → 200', async () => {
    const id = await tao('Của người.')
    expect((await put(id, { markdown: 'Đè.', chapNhanGhiDe: true })).status).toBe(200)
    expect((await doc(id)).markdown).toContain('Đè.')
  })

  it('nhãn wiki đi kèm nhãn khác vẫn qua gate (some, không phải mảng bằng nhau) → 200', async () => {
    const id = await tao('Cũ.', ['kinh doanh', 'wiki', 'nguồn'])
    expect((await put(id, { markdown: 'Mới.' })).status).toBe(200)
    expect((await doc(id)).markdown).toContain('Mới.')
  })

  it('append lên trang không nhãn KHÔNG bị chặn', async () => {
    const id = await tao('Của người.')
    const res = await app.request(`/api/agent/pages/${id}/append`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Nối thêm.' }),
    })
    expect(res.status).toBe(200)
    const { markdown } = await doc(id)
    expect(markdown).toContain('Của người.')
    expect(markdown).toContain('Nối thêm.')
  })

  it('thứ tự: 403 sở hữu đứng TRƯỚC 409 mất mát khi trang vừa không nhãn vừa có công thức', async () => {
    const id = await tao(BANG_CONG_THUC)
    const res = await put(id, { markdown: 'Đè.' })
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('khong_phai_trang_wiki')
    // Mở khoá sở hữu thì gate mất mát mới lên tiếng.
    const res2 = await put(id, { markdown: 'Đè.', chapNhanGhiDe: true })
    expect(res2.status).toBe(409)
    expect((await res2.json()).error).toBe('lossy_overwrite')
  })

  it('thứ tự: 404 trang lạ đứng TRƯỚC 403 (không lộ gì về trang không tồn tại)', async () => {
    expect((await put('khong-co', { markdown: 'a' })).status).toBe(404)
  })

  it('thứ tự: 400 body rỗng đứng TRƯỚC 403', async () => {
    const id = await tao('Của người.')
    expect((await put(id, { markdown: '   ' })).status).toBe(400)
  })

  it('gỡ nhãn wiki giữa hai lượt → lượt PUT sau 403 (guard đọc meta tươi mỗi request)', async () => {
    const id = await tao('Cũ.', ['wiki'])
    expect((await put(id, { markdown: 'Lượt một.' })).status).toBe(200)
    const patch = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ nhan: null }),
    })
    expect(patch.status).toBe(200)
    const res = await put(id, { markdown: 'Lượt hai.' })
    expect(res.status).toBe(403)
    expect((await doc(id)).markdown).toContain('Lượt một.')
  })

  it('chapNhanGhiDe: true đè trang của người → có console.warn nêu id trang và nhãn', async () => {
    const id = await tao('Của người.', ['tai-lieu'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await put(id, { markdown: 'Đè.', chapNhanGhiDe: true })).status).toBe(200)
    const dong = canhBao.mock.calls.filter((c) => String(c[0]).includes('chapNhanGhiDe'))
    expect(dong).toHaveLength(1)
    expect(String(dong[0][0])).toContain(id)
    expect(String(dong[0][0])).toContain('tai-lieu')
    canhBao.mockRestore()
  })

  it('PUT lên trang wiki bình thường KHÔNG cảnh báo (warn chỉ dành cho đường đè)', async () => {
    const id = await tao('Cũ.', ['wiki'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await put(id, { markdown: 'Mới.', chapNhanGhiDe: true })).status).toBe(200)
    expect(canhBao.mock.calls.filter((c) => String(c[0]).includes('chapNhanGhiDe'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  it('request bị 409 mất mát KHÔNG để lại warn — nhật ký chỉ ghi lượt đè THẬT', async () => {
    // Warn `chapNhanGhiDe` là nguồn tín hiệu DUY NHẤT về đường đè tường minh;
    // ghi cho một request bị chặn (không ghi byte nào) là dương tính giả làm
    // loãng đúng thứ nó sinh ra để canh. Ca này khoá thứ tự: warn phải nằm SAU
    // gate mất mát, không phải trước.
    const id = await tao(BANG_CONG_THUC, ['tai-lieu'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await put(id, { markdown: 'Đè.', chapNhanGhiDe: true })).status).toBe(409)
    expect(canhBao.mock.calls.filter((c) => String(c[0]).includes('chapNhanGhiDe'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  // TOCTOU. Gate sớm đọc nhãn TRƯỚC ít nhất một `await`; PATCH gỡ
  // `wiki` chen vào đúng cửa sổ đó (hook `truocNapTrang` chạy khi Hocuspocus
  // nạp doc trang cho lượt ghi). Nếu chỉ có gate sớm: thấy `wiki` → cho qua →
  // ghi đè dù lúc ghi trang đã là trang của người → 200. Gate trong transact
  // đọc nhãn tươi → 403, nội dung không đổi.
  it('PATCH gỡ wiki chen giữa gate và lượt ghi → PUT vẫn 403, nội dung không đổi', async () => {
    const id = await tao('Cũ.', ['wiki'])
    let daChen = 0
    hong.truocNapTrang = async (ten) => {
      if (!ten.endsWith(`/page:${id}`) || daChen > 0) return
      daChen++
      const patch = await app.request(`/api/agent/pages/${id}`, {
        method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
        body: JSON.stringify({ nhan: null }),
      })
      expect(patch.status).toBe(200)
    }
    const res = await put(id, { markdown: 'Đè.' })
    expect(daChen, 'hook đua phải THẬT SỰ chạy, không thì ca này xanh rỗng').toBe(1)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'khong_phai_trang_wiki', nhan: [] })
    expect((await doc(id)).markdown).toContain('Cũ.')
    expect((await doc(id)).markdown).not.toContain('Đè.')
  })
})

// Hai ca đua. Một: gate 409 `lossy_overwrite` phải đọc `docUpdate` TRONG
// transact — cùng lớp TOCTOU như gate sở hữu. Hai: lượt PUT
// bị từ chối TRONG transact (403/404/409) vẫn đi qua `disconnect()` → UPSERT
// → bump `updated_at` của page doc: reset đồng hồ GC 30 ngày của doc mồ côi và
// làm cache tìm toàn văn miss một lần. Cả hai chỉ xảy ra khi đua.
describe('gate 409 trong transact; lượt bị từ chối không bump updated_at', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let store: Store
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let hong: HongTuyChon
  beforeEach(async () => {
    hong = {}
    ;({ app, coKeyAlice, store, hocuspocus } = await dungApp(hong))
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const tao = async (markdown: string, nhan: string[] = ['wiki']) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown, nhan }),
    })
    return (await res.json()).id as string
  }
  const put = (id: string, body: object) => app.request(`/api/agent/pages/${id}/content`, {
    method: 'PUT', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const patch = (id: string, body: object) => app.request(`/api/agent/pages/${id}`, {
    method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const doc = async (id: string) =>
    (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()
  const tenTrang = (id: string) => `alice/page:${id}`
  const BANG_CONG_THUC = '| Khoản | Tiền |\n| --- | --- |\n| A | 100 |\n| Tổng | =SUM(B1:B2) |\n'

  /** Hook đua: chạy `chen` đúng một lần khi Hocuspocus nạp doc TRANG cho lượt
   *  ghi của PUT (sau mọi gate sớm, trước transact). Trả bộ đếm để test khẳng
   *  định hook THẬT SỰ chạy. */
  const chenMotLan = (id: string, chen: () => Promise<void>) => {
    const dem = { n: 0 }
    hong.truocNapTrang = async (ten) => {
      if (!ten.endsWith(`/page:${id}`) || dem.n > 0) return
      dem.n++
      await chen()
    }
    return dem
  }

  it('nội dung thành lossy chen giữa gate sớm và lượt ghi → PUT 409 kèm matMat, công thức còn nguyên', async () => {
    const id = await tao('Cũ.')
    // Gate sớm đọc bản SẠCH từ store; hook thay blob trong store bằng bản có
    // công thức ngay trước khi Hocuspocus nạp doc cho transact — mô phỏng một
    // lượt ghi khác (người dùng dán bảng) lọt vào đúng cửa sổ đó.
    const dem = chenMotLan(id, async () => {
      store.docs.set(tenTrang(id), chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks(BANG_CONG_THUC), 'replace'))
    })
    const res = await put(id, { markdown: 'Đè.' })
    expect(dem.n, 'hook đua phải THẬT SỰ chạy').toBe(1)
    expect(res.status).toBe(409)
    expect((await res.json()).matMat).toContain('table:congThuc')
    const sau = await doc(id)
    expect(sau.matMat).toContain('table:congThuc')
    expect(sau.markdown).not.toContain('Đè.')
  })

  it('PUT bị 403 trong transact (PATCH gỡ wiki chen giữa) → updated_at của page doc KHÔNG đổi', async () => {
    const id = await tao('Cũ.')
    const mocTruoc = store.mocs.get(tenTrang(id))
    expect(mocTruoc).toBeDefined()
    const dem = chenMotLan(id, async () => {
      expect((await patch(id, { nhan: null })).status).toBe(200)
    })
    const res = await put(id, { markdown: 'Đè.' })
    expect(dem.n).toBe(1)
    expect(res.status).toBe(403)
    expect(store.mocs.get(tenTrang(id))).toBe(mocTruoc)
    // Đối chứng: lượt ghi THẬT vẫn bump (gate xác nhận persist còn nguyên).
    expect((await put(id, { markdown: 'Đè.', chapNhanGhiDe: true })).status).toBe(200)
    expect(store.mocs.get(tenTrang(id))).not.toBe(mocTruoc)
  })

  it('PUT bị 409 trong transact → updated_at của page doc VÀ của workspace KHÔNG đổi', async () => {
    const id = await tao('Cũ.')
    const mocTruoc = store.mocs.get(tenTrang(id))
    // `suaNoiDung` chế độ replace mở thêm direct connection CHỈ ĐỌC lên
    // workspace (kiểm sở hữu/nhãn tươi); `disconnect()` của nó không được
    // bump workspace khi lượt ghi bị từ chối.
    const mocWsTruoc = store.mocs.get('alice/workspace')
    expect(mocWsTruoc).toBeDefined()
    chenMotLan(id, async () => {
      store.docs.set(tenTrang(id), chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks(BANG_CONG_THUC), 'replace'))
    })
    expect((await put(id, { markdown: 'Đè.' })).status).toBe(409)
    expect(store.mocs.get(tenTrang(id))).toBe(mocTruoc)
    expect(store.mocs.get('alice/workspace')).toBe(mocWsTruoc)
  })

  it('trang bị xoá mềm chen giữa → PUT 404 và updated_at của page doc KHÔNG đổi', async () => {
    const id = await tao('Cũ.')
    const mocTruoc = store.mocs.get(tenTrang(id))
    const dem = chenMotLan(id, async () => {
      const conn = await hocuspocus.openDirectConnection('alice/workspace')
      await conn.transact((d) => {
        const hienTai = Y.encodeStateAsUpdate(d)
        const meta = chuyenDoi.docDanhSachTrang(hienTai).find((p) => p.id === id)!
        Y.applyUpdate(d, chuyenDoi.taoTrangUpdate(hienTai, { ...meta, deletedAt: '2026-09-18T00:00:00.000Z' }))
      })
      await conn.disconnect()
    })
    const res = await put(id, { markdown: 'Đè.' })
    expect(dem.n).toBe(1)
    expect(res.status).toBe(404)
    expect(store.mocs.get(tenTrang(id))).toBe(mocTruoc)
  })

  // Không cần đua: PATCH thêm `wiki` lên trang của người bị gate TRONG transact
  // của workspace doc — cùng cơ chế, kiểm được tất định.
  it('PATCH nhan bị 403 trong transact → updated_at của workspace KHÔNG đổi', async () => {
    const id = await tao('Của người.', [])
    const mocTruoc = store.mocs.get('alice/workspace')
    expect(mocTruoc).toBeDefined()
    expect((await patch(id, { nhan: ['wiki'] })).status).toBe(403)
    expect(store.mocs.get('alice/workspace')).toBe(mocTruoc)
    expect((await patch(id, { title: 'Đổi' })).status).toBe(200)
    expect(store.mocs.get('alice/workspace')).not.toBe(mocTruoc)
  })

  // Bỏ qua store CHỈ khi doc không còn update nào chưa persist: một kết nối
  // khác vừa sửa doc thì lượt persist debounce của họ có thể bị `disconnect()`
  // của ta thay thế — lúc đó vẫn phải ghi (UPSERT vô hại, mất một lần flush
  // thì không). Ngược lại, kết nối khác chỉ ĐỌC (không update) thì doc trong
  // RAM đúng bằng Postgres, bỏ qua là đúng — `clientsCount` không phân biệt
  // được hai ca này (ca socket thật ở collab.test.ts).
  it('doc còn update chưa persist của kết nối khác lúc bị từ chối → vẫn store (không bỏ flush của người khác)', async () => {
    const id = await tao('Của người.', [])
    const giu = await hocuspocus.openDirectConnection('alice/workspace')
    try {
      const mocTruoc = store.mocs.get('alice/workspace')
      await giu.transact((d) => { d.getMap('_kiem').set('k', 1) })
      expect(store.mocs.get('alice/workspace'), 'debounce 2 s: chưa persist ngay').toBe(mocTruoc)
      expect((await patch(id, { nhan: ['wiki'] })).status).toBe(403)
      expect(store.mocs.get('alice/workspace')).not.toBe(mocTruoc)
      const kiem = new Y.Doc()
      Y.applyUpdate(kiem, store.docs.get('alice/workspace')!)
      expect(kiem.getMap('_kiem').get('k'), 'update của kết nối khác phải nằm trong bản đã ghi').toBe(1)
    } finally {
      await giu.disconnect()
    }
  })

  it('kết nối khác chỉ ĐỌC (không update) lúc bị từ chối → không bump (không có gì để mất)', async () => {
    const id = await tao('Của người.', [])
    const giu = await hocuspocus.openDirectConnection('alice/workspace')
    try {
      const mocTruoc = store.mocs.get('alice/workspace')
      expect((await patch(id, { nhan: ['wiki'] })).status).toBe(403)
      expect(store.mocs.get('alice/workspace')).toBe(mocTruoc)
    } finally {
      await giu.disconnect()
    }
  })
})

describe('bảng: GET/PATCH /api/agent/pages/:id/bang', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let coKeyBob: Awaited<ReturnType<typeof dungApp>>['coKeyBob']
  let store: Store
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let hong: HongTuyChon
  beforeEach(async () => {
    hong = {}
    ;({ app, coKeyAlice, coKeyBob, store, hocuspocus } = await dungApp(hong))
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const BANG = '## Mẫu\n\n| Mã | Tên | Mô tả |\n| --- | --- | --- |\n| a | Một | m1 |\n| b | Hai | m2 |\n'
  const tenTrang = (id: string) => `alice/page:${id}`
  const tao = async (markdown: string, nhan: string[] | undefined = ['wiki']) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown, ...(nhan ? { nhan } : {}) }),
    })
    expect(res.status).toBe(201)
    return (await res.json()).id as string
  }
  const lay = (id: string, tieuDe: string | null = 'Mẫu', key: Record<string, string> = coKeyAlice) =>
    app.request(`/api/agent/pages/${id}/bang${tieuDe === null ? '' : `?tieuDe=${encodeURIComponent(tieuDe)}`}`, { headers: key })
  const sua = (id: string, body: unknown, key: Record<string, string> = coKeyAlice) => app.request(`/api/agent/pages/${id}/bang`, {
    method: 'PATCH', headers: { ...key, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const hang = async (id: string, tieuDe = 'Mẫu') =>
    (await (await lay(id, tieuDe)).json()).hang as { khoa: string; o: Record<string, string>; rev: string }[]
  const patchMeta = (id: string, body: object) => app.request(`/api/agent/pages/${id}`, {
    method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const dsTrang = async () =>
    (await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()).pages as { id: string; lienKet?: string[] }[]
  const chenMotLan = (id: string, chen: () => Promise<void>) => {
    const dem = { n: 0 }
    hong.truocNapTrang = async (ten) => {
      if (!ten.endsWith(`/page:${id}`) || dem.n > 0) return
      dem.n++
      await chen()
    }
    return dem
  }
  const loiBody = async (res: Response, status: number, body: unknown) => {
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(body)
  }

  describe('GET', () => {
    it('200 with cot, hang (khoa, o, rev) and khoaTrung on a wiki page', async () => {
      const id = await tao(BANG)
      const res = await lay(id)
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.cot).toEqual(['Mã', 'Tên', 'Mô tả'])
      expect(body.khoaTrung).toEqual([])
      expect(body.hang).toHaveLength(2)
      expect(body.hang[0]).toMatchObject({ khoa: 'a', o: { Mã: 'a', Tên: 'Một', 'Mô tả': 'm1' } })
      expect(body.hang[0].rev).toMatch(/^[0-9a-f]{16}$/)
    })

    it('no label gate on read: a page WITHOUT wiki is readable', async () => {
      const id = await tao(BANG, undefined)
      expect((await lay(id)).status).toBe(200)
    })

    it('?tieuDe missing, empty, or over 200 chars → 400 invalid_body', async () => {
      const id = await tao(BANG)
      for (const t of [null, '', 'x'.repeat(201)]) {
        await loiBody(await lay(id, t), 400, { error: 'invalid_body' })
      }
    })

    it('?tieuDe of only whitespace → 400 invalid_body', async () => {
      const id = await tao(BANG)
      await loiBody(await lay(id, '   '), 400, { error: 'invalid_body' })
    })

    it('unknown page / another user\'s page → 404 not_found', async () => {
      const id = await tao(BANG)
      await loiBody(await lay('khong-co'), 404, { error: 'not_found' })
      await loiBody(await lay(id, 'Mẫu', coKeyBob), 404, { error: 'not_found' })
    })

    it('no heading match → 404 khong_co_bang', async () => {
      const id = await tao(BANG)
      await loiBody(await lay(id, 'Khác'), 404, { error: 'khong_co_bang' })
    })

    it('page that never stored a document → 404 khong_co_bang, not bang_khong_chuan', async () => {
      await seedTrang(hocuspocus, 'alice', { id: 'trong', title: 'Rỗng', order: 0, createdAt: '2026-08-23T00:00:00.000Z' })
      await loiBody(await lay('trong'), 404, { error: 'khong_co_bang' })
    })

    it('duplicate headings → 409 tieu_de_trung; non-standard table → 409 bang_khong_chuan', async () => {
      const dup = await tao(`${BANG}\n${BANG}`)
      await loiBody(await lay(dup), 409, { error: 'tieu_de_trung' })
      const ten = await tao('## Mẫu\n\n| a | A |\n| --- | --- |\n| 1 | 2 |\n')
      await loiBody(await lay(ten), 409, { error: 'bang_khong_chuan' })
    })

    it('bundle not loaded → 503 agent_unavailable on both verbs', async () => {
      await collabServer?.destroy()
      collabServer = null
      rmSync(dir, { recursive: true, force: true })
      const sach = await dungApp({ khongCoBundle: true })
      const res = await sach.app.request('/api/agent/pages/x/bang?tieuDe=M', { headers: sach.coKeyAlice })
      expect(res.status).toBe(503)
      expect((await res.json()).error).toBe('agent_unavailable')
      expect((await sach.app.request('/api/agent/pages/x/bang', {
        method: 'PATCH', headers: { ...sach.coKeyAlice, 'content-type': 'application/json' }, body: '{}',
      })).status).toBe(503)
    })
  })

  describe('PATCH writes', () => {
    it('creates a row at the end → 200 { khoa, rev, taoMoi: true }', async () => {
      const id = await tao(BANG)
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'c', o: { Tên: 'Ba' } })
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body).toEqual({ khoa: 'c', rev: expect.stringMatching(/^[0-9a-f]{16}$/), taoMoi: true })
      const ds = await hang(id)
      expect(ds.map((h) => h.khoa)).toEqual(['a', 'b', 'c'])
      expect(ds[2].rev).toBe(body.rev)
      expect(ds[2].o).toEqual({ Mã: 'c', Tên: 'Ba', 'Mô tả': '' })
    })

    it('updates only the given cells of an existing row → taoMoi: false', async () => {
      const id = await tao(BANG)
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'Mới' } })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ khoa: 'a', taoMoi: false })
      expect((await hang(id))[0].o).toEqual({ Mã: 'a', Tên: 'Mới', 'Mô tả': 'm1' })
    })

    it('a change that alters nothing → 200, writes no byte', async () => {
      const id = await tao(BANG)
      const moc = store.mocs.get(tenTrang(id))
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'Một' } })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ khoa: 'a', taoMoi: false })
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
    })

    it('xoa deletes the row → 200 { khoa, daXoa: true }; again → daXoa: false without a write', async () => {
      const id = await tao(BANG)
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: 'a', xoa: true }), 200, { khoa: 'a', daXoa: true })
      expect((await hang(id)).map((h) => h.khoa)).toEqual(['b'])
      const moc = store.mocs.get(tenTrang(id))
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: 'a', xoa: true }), 200, { khoa: 'a', daXoa: false })
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
    })

    it('ifMatch with the current rev → applies', async () => {
      const id = await tao(BANG)
      const rev = (await hang(id))[0].rev
      expect((await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'X' }, ifMatch: rev })).status).toBe(200)
      expect((await hang(id))[0].o.Tên).toBe('X')
    })

    it('ifMatch stale → 412 rev_lech with the current rev and cells', async () => {
      const id = await tao(BANG)
      const [a] = await hang(id)
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'X' }, ifMatch: '0000000000000000' })
      await loiBody(res, 412, { error: 'rev_lech', rev: a.rev, o: a.o })
      expect((await hang(id))[0].o.Tên).toBe('Một')
    })

    it('ifMatch on a missing row → 412 rev_lech with rev: null, o: null', async () => {
      const id = await tao(BANG)
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'zz', o: { Tên: 'X' }, ifMatch: '0000000000000000' })
      await loiBody(res, 412, { error: 'rev_lech', rev: null, o: null })
    })

    it('deleting a row that held an @page link refreshes meta.lienKet', async () => {
      const dich = await tao('Đích.')
      const id = await tao(`## Mẫu\n\n| Mã | Tên |\n| --- | --- |\n| a | [Đích](?page=${dich}) |\n`)
      expect((await dsTrang()).find((p) => p.id === id)?.lienKet ?? []).toContain(dich)
      expect((await sua(id, { tieuDe: 'Mẫu', khoa: 'a', xoa: true })).status).toBe(200)
      expect((await dsTrang()).find((p) => p.id === id)?.lienKet ?? []).not.toContain(dich)
    })

    it('Postgres down on store → 503 store_failed', async () => {
      const id = await tao(BANG)
      hong.storeHong = true
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: 'c', o: { Tên: 'Ba' } }), 503, { error: 'store_failed' })
    })
  })

  describe('PATCH rejections (validation order)', () => {
    const base = { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'X' } }

    it('400 invalid_body: bad JSON, tieuDe, khoa, ifMatch, xoa, o shape and values', async () => {
      const id = await tao(BANG)
      const sai: unknown[] = [
        'không phải json', [], { ...base, tieuDe: '' }, { ...base, tieuDe: 'x'.repeat(201) }, { ...base, tieuDe: 5 },
        { ...base, khoa: '' }, { ...base, khoa: '   ' }, { ...base, khoa: 7 },
        { ...base, ifMatch: 3 }, { ...base, xoa: 'true' },
        { ...base, o: [] }, { ...base, o: null },
        { tieuDe: 'Mẫu', khoa: 'a' },
        { tieuDe: 'Mẫu', khoa: 'a', xoa: true, o: {} },
        { ...base, o: { Tên: 'a\nb' } },
        { ...base, o: { Tên: 'a\rb' } }, { ...base, khoa: 'a\rb' },
        { ...base, tieuDe: '   ' }, { tieuDe: 'Mẫu', khoa: 'a', o: {} },
        { ...base, o: { Tên: 'x'.repeat(2001) } },
        { ...base, o: { Tên: 5 } },
      ]
      for (const b of sai) {
        const res = await sua(id, b)
        expect(res.status, JSON.stringify(b)).toBe(400)
        expect(await res.json()).toEqual({ error: 'invalid_body' })
      }
    })

    it('a value of exactly 2000 chars is accepted', async () => {
      const id = await tao(BANG)
      expect((await sua(id, { ...base, o: { Tên: 'x'.repeat(2000) } })).status).toBe(200)
    })

    it('the key column inside o → 400 invalid_body', async () => {
      const id = await tao(BANG)
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Mã: 'z' } }), 400, { error: 'invalid_body' })
    })

    it('khoa obeys the cell rules: = → 400 o_cong_thuc, newline or 2001 chars → 400 invalid_body, page unchanged', async () => {
      const id = await tao(BANG)
      const moc = store.mocs.get(tenTrang(id))
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: '=SUM(B1:B9)', o: { Tên: 'x' } }), 400, { error: 'o_cong_thuc' })
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: '=SUM(B1:B9)', xoa: true }), 400, { error: 'o_cong_thuc' })
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: 'a\nb', o: { Tên: 'x' } }), 400, { error: 'invalid_body' })
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: 'k'.repeat(2001), o: { Tên: 'x' } }), 400, { error: 'invalid_body' })
      expect((await hang(id)).map((h) => h.khoa)).toEqual(['a', 'b'])
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
      expect((await sua(id, { tieuDe: 'Mẫu', khoa: 'k'.repeat(2000), o: { Tên: 'x' } })).status).toBe(200)
    })

    it('leading whitespace before = is still a formula: khoa and o value → 400 o_cong_thuc, page unchanged', async () => {
      const id = await tao(BANG)
      const moc = store.mocs.get(tenTrang(id))
      await loiBody(await sua(id, { tieuDe: 'Mẫu', khoa: ' =1', o: { Tên: 'x' } }), 400, { error: 'o_cong_thuc' })
      await loiBody(await sua(id, { ...base, o: { Tên: ' =SUM(A1)' } }), 400, { error: 'o_cong_thuc' })
      expect((await hang(id)).map((h) => h.khoa)).toEqual(['a', 'b'])
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
    })

    it('a value starting with = → 400 o_cong_thuc', async () => {
      const id = await tao(BANG)
      await loiBody(await sua(id, { ...base, o: { Tên: '=SUM(A1)' } }), 400, { error: 'o_cong_thuc' })
    })

    it('body is checked before the page: 400 beats 404', async () => {
      await loiBody(await sua('khong-co', { ...base, khoa: '' }), 400, { error: 'invalid_body' })
      await loiBody(await sua('khong-co', base), 404, { error: 'not_found' })
    })

    it('another user\'s page → 404 not_found', async () => {
      const id = await tao(BANG)
      await loiBody(await sua(id, base, coKeyBob), 404, { error: 'not_found' })
    })

    it('label gate: no wiki → 403 khong_phai_trang_wiki with nhan; chapNhanGhiDe does not open it', async () => {
      const id = await tao(BANG, ['tai-lieu'])
      await loiBody(await sua(id, base), 403, { error: 'khong_phai_trang_wiki', nhan: ['tai-lieu'] })
      await loiBody(await sua(id, { ...base, chapNhanGhiDe: true }), 403, { error: 'khong_phai_trang_wiki', nhan: ['tai-lieu'] })
      expect((await hang(id))[0].o.Tên).toBe('Một')
    })

    it('nguon page → 403 trang_nguon_chi_append before khong_phai_trang_wiki', async () => {
      const id = await tao(BANG, ['nguon', 'wiki'])
      await loiBody(await sua(id, base), 403, { error: 'trang_nguon_chi_append', nhan: ['nguon', 'wiki'] })
    })

    it('page that never stored a document → 404 khong_co_bang (after the gate)', async () => {
      await seedTrang(hocuspocus, 'alice', { id: 'trong', title: 'Rỗng', order: 0, createdAt: '2026-08-23T00:00:00.000Z', nhan: ['wiki'] })
      await loiBody(await sua('trong', base), 404, { error: 'khong_co_bang' })
    })

    it('404 khong_co_bang, 409 tieu_de_trung, 409 bang_khong_chuan', async () => {
      const id = await tao(BANG)
      await loiBody(await sua(id, { ...base, tieuDe: 'Khác' }), 404, { error: 'khong_co_bang' })
      const dup = await tao(`${BANG}\n${BANG}`)
      await loiBody(await sua(dup, base), 409, { error: 'tieu_de_trung' })
      const ten = await tao('## Mẫu\n\n| a | A |\n| --- | --- |\n| 1 | 2 |\n')
      await loiBody(await sua(ten, { ...base, khoa: '1' }), 409, { error: 'bang_khong_chuan' })
    })

    it('409 bang_co_cong_thuc when any cell starts with =', async () => {
      const id = await tao('## Mẫu\n\n| Mã | Tên |\n| --- | --- |\n| a | 1 |\n| t | =SUM(B1:B2) |\n')
      await loiBody(await sua(id, base), 409, { error: 'bang_co_cong_thuc' })
    })

    it('409 cot_la carries the column names', async () => {
      const id = await tao(BANG)
      await loiBody(await sua(id, { ...base, o: { Lạ: 'x' } }), 409, { error: 'cot_la', cot: ['Mã', 'Tên', 'Mô tả'] })
    })

    it('409 khoa_trung when the target key appears twice; GET lists it in khoaTrung', async () => {
      const id = await tao('## Mẫu\n\n| Mã | Tên |\n| --- | --- |\n| a | 1 |\n| a | 2 |\n')
      await loiBody(await sua(id, base), 409, { error: 'khoa_trung' })
      expect((await (await lay(id)).json()).khoaTrung).toEqual(['a'])
    })
  })

  describe('gate re-checked inside the transact; a rejected write leaves updated_at alone', () => {
    it('wiki label removed between the early gate and the write → 403, row unchanged, no bump', async () => {
      const id = await tao(BANG)
      const moc = store.mocs.get(tenTrang(id))
      const dem = chenMotLan(id, async () => {
        expect((await patchMeta(id, { nhan: null })).status).toBe(200)
      })
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'Đè' } })
      expect(dem.n).toBe(1)
      await loiBody(res, 403, { error: 'khong_phai_trang_wiki', nhan: [] })
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
      expect((await hang(id))[0].o.Tên).toBe('Một')
    })

    it('a formula pasted between the early read and the write → 409 bang_co_cong_thuc, no bump', async () => {
      const id = await tao(BANG)
      const moc = store.mocs.get(tenTrang(id))
      const dem = chenMotLan(id, async () => {
        store.docs.set(tenTrang(id), chuyenDoi.suaNoiDungUpdate(null,
          chuyenDoi.markdownToBlocks('## Mẫu\n\n| Mã | Tên |\n| --- | --- |\n| a | =SUM(B1:B2) |\n'), 'replace'))
      })
      const res = await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'Đè' } })
      expect(dem.n).toBe(1)
      await loiBody(res, 409, { error: 'bang_co_cong_thuc' })
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
    })

    it('rejected writes (412, 409) bump neither the page nor the workspace doc', async () => {
      const id = await tao(BANG)
      const moc = store.mocs.get(tenTrang(id))
      const mocWs = store.mocs.get('alice/workspace')
      expect((await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'X' }, ifMatch: '0000000000000000' })).status).toBe(412)
      expect((await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Lạ: 'X' } })).status).toBe(409)
      expect(store.mocs.get(tenTrang(id))).toBe(moc)
      expect(store.mocs.get('alice/workspace')).toBe(mocWs)
      expect((await sua(id, { tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'Đổi' } })).status).toBe(200)
      expect(store.mocs.get(tenTrang(id))).not.toBe(moc)
    })
  })
})

describe('trang nguon là append-only (PUT content → 403 trang_nguon_chi_append)', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let hong: HongTuyChon
  beforeEach(async () => { hong = {}; ({ app, coKeyAlice } = await dungApp(hong)) })
  afterEach(async () => {
    await collabServer?.destroy(); collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })
  const tao = async (markdown: string, nhan?: string[]) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown, ...(nhan ? { nhan } : {}) }),
    })
    expect(res.status).toBe(201)
    return (await res.json()).id as string
  }
  const put = (id: string, body: object) => app.request(`/api/agent/pages/${id}/content`, {
    method: 'PUT', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const doc = async (id: string) =>
    (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()

  it('["nguon","wiki"] → 403 trang_nguon_chi_append dù có wiki; nội dung không đổi', async () => {
    const id = await tao('Nguồn.', ['nguon', 'wiki'])
    const res = await put(id, { markdown: 'Đè.' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'trang_nguon_chi_append', nhan: ['nguon', 'wiki'] })
    expect((await doc(id)).markdown).toContain('Nguồn.')
  })

  it('chapNhanGhiDe: true KHÔNG mở được đường này → vẫn 403', async () => {
    const id = await tao('Nguồn.', ['nguon', 'wiki'])
    expect((await put(id, { markdown: 'Đè.', chapNhanGhiDe: true })).status).toBe(403)
    expect((await doc(id)).markdown).toContain('Nguồn.')
  })

  it('chỉ có nguon (không wiki) → mã là trang_nguon_chi_append, KHÔNG phải khong_phai_trang_wiki', async () => {
    const id = await tao('Nguồn.', ['Nguon', 'kinh doanh'])
    const res = await put(id, { markdown: 'Đè.' })
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('trang_nguon_chi_append')
  })

  it('append lên trang nguon vẫn 200', async () => {
    const id = await tao('Nguồn.', ['nguon'])
    const res = await app.request(`/api/agent/pages/${id}/append`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Nối.' }),
    })
    expect(res.status).toBe(200)
    expect((await doc(id)).markdown).toContain('Nối.')
  })

  it('POST tạo trang với ["nguon","wiki"] vẫn được (gate chỉ nói về sửa)', async () => {
    const id = await tao('Nguồn.', ['nguon', 'wiki'])
    expect((await doc(id)).meta.nhan).toEqual(['nguon', 'wiki'])
  })

  // Cùng lớp TOCTOU với ca PATCH gỡ wiki ở trên nhưng chiều ngược: trang wiki thường, PATCH
  // THÊM `nguon` chen vào giữa gate sớm và lượt ghi → gate tươi phải chặn.
  it('PATCH thêm nguon chen giữa gate và lượt ghi → PUT 403 trang_nguon_chi_append', async () => {
    const id = await tao('Cũ.', ['wiki'])
    let daChen = 0
    hong.truocNapTrang = async (ten) => {
      if (!ten.endsWith(`/page:${id}`) || daChen > 0) return
      daChen++
      // Trang đang là wiki nên thêm `nguon` không cần cờ.
      const patch = await app.request(`/api/agent/pages/${id}`, {
        method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
        body: JSON.stringify({ nhan: ['wiki', 'nguon'] }),
      })
      expect(patch.status).toBe(200)
    }
    const res = await put(id, { markdown: 'Đè.' })
    expect(daChen).toBe(1)
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('trang_nguon_chi_append')
    expect((await doc(id)).markdown).toContain('Cũ.')
  })
})

describe('gate PATCH nhan — thêm nhãn hệ thống / gỡ nguon cần chapNhanGhiDe', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  beforeEach(async () => { ;({ app, coKeyAlice } = await dungApp()) })
  afterEach(async () => {
    await collabServer?.destroy(); collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })
  const tao = async (nhan?: string[]) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Trang', markdown: 'x', ...(nhan ? { nhan } : {}) }),
    })
    expect(res.status).toBe(201)
    return (await res.json()).id as string
  }
  const patch = (id: string, body: object) => app.request(`/api/agent/pages/${id}`, {
    method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const nhanCua = async (id: string) =>
    (await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()).meta.nhan

  it('trang của người + thêm wiki → 403 khong_phai_trang_wiki kèm nhan cũ; nhãn không đổi', async () => {
    const id = await tao(['kinh doanh'])
    const res = await patch(id, { nhan: ['kinh doanh', 'wiki'] })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'khong_phai_trang_wiki', nhan: ['kinh doanh'] })
    expect(await nhanCua(id)).toEqual(['kinh doanh'])
  })

  it('trang không nhãn + thêm nguon → 403 khong_phai_trang_wiki kèm nhan: []', async () => {
    const id = await tao()
    const res = await patch(id, { nhan: ['Nguon'] })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'khong_phai_trang_wiki', nhan: [] })
    expect(await nhanCua(id)).toBeUndefined()
  })

  it('trang của người + chapNhanGhiDe: true + thêm wiki → 200 và console.warn nêu id, nhãn cũ, nhãn mới', async () => {
    const id = await tao(['kinh doanh'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await patch(id, { nhan: ['kinh doanh', 'wiki'], chapNhanGhiDe: true })).status).toBe(200)
    expect(await nhanCua(id)).toEqual(['kinh doanh', 'wiki'])
    const dong = canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent] chapNhanGhiDe: PATCH nhan'))
    expect(dong).toHaveLength(1)
    expect(String(dong[0][0])).toContain(id)
    expect(String(dong[0][0])).toContain('kinh doanh')
    expect(String(dong[0][0])).toContain('wiki')
    canhBao.mockRestore()
  })

  it.each([
    ['chuỗi "true"', 'true'],
    ['số 1', 1],
  ])('chapNhanGhiDe kiểu %s không phải true → vẫn 403', async (_t, gia) => {
    const id = await tao()
    expect((await patch(id, { nhan: ['wiki'], chapNhanGhiDe: gia })).status).toBe(403)
    expect(await nhanCua(id)).toBeUndefined()
  })

  it('trang nguon + nhan: null → 403 trang_nguon_chi_append; nhãn còn nguyên', async () => {
    const id = await tao(['nguon', 'ky-thuat'])
    const res = await patch(id, { nhan: null })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'trang_nguon_chi_append', nhan: ['nguon', 'ky-thuat'] })
    expect(await nhanCua(id)).toEqual(['nguon', 'ky-thuat'])
  })

  it('trang nguon + mảng mới thiếu nguon → 403 trang_nguon_chi_append', async () => {
    const id = await tao(['nguon', 'ky-thuat'])
    expect((await patch(id, { nhan: ['ky-thuat'] })).status).toBe(403)
    expect(await nhanCua(id)).toEqual(['nguon', 'ky-thuat'])
  })

  it('trang ["nguon","wiki"] gỡ nguon → 403 (luật nguon áp cho MỌI trang, kể cả wiki)', async () => {
    const id = await tao(['nguon', 'wiki'])
    expect((await patch(id, { nhan: ['wiki'] })).status).toBe(403)
    expect((await (await patch(id, { nhan: ['wiki'] })).json()).error).toBe('trang_nguon_chi_append')
  })

  it('trang nguon + chapNhanGhiDe: true + gỡ nguon → 200 và warn', async () => {
    const id = await tao(['nguon'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await patch(id, { nhan: null, chapNhanGhiDe: true })).status).toBe(200)
    expect(await nhanCua(id)).toBeUndefined()
    expect(canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent] chapNhanGhiDe: PATCH nhan'))).toHaveLength(1)
    canhBao.mockRestore()
  })

  it('Triage sống: trang nguon thêm luu-tru (giữ nguon) → 200, không warn', async () => {
    const id = await tao(['nguon'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await patch(id, { nhan: ['nguon', 'luu-tru'] })).status).toBe(200)
    expect(await nhanCua(id)).toEqual(['nguon', 'luu-tru'])
    expect(canhBao.mock.calls.filter((c) => String(c[0]).includes('chapNhanGhiDe'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  it('trang của người thêm luu-tru và nhãn tự do → 200 (không phải nhãn hệ thống)', async () => {
    const id = await tao(['kinh doanh'])
    expect((await patch(id, { nhan: ['kinh doanh', 'luu-tru', 'đọc sau'] })).status).toBe(200)
    expect(await nhanCua(id)).toEqual(['kinh doanh', 'luu-tru', 'đọc sau'])
  })

  it('trang wiki thêm nguon → 200 không cờ nhưng CÓ warn "thêm nhãn hệ thống"; gỡ wiki → 200 (hạ quyền), không warn', async () => {
    const id = await tao(['wiki'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await patch(id, { nhan: ['wiki', 'nguon'] })).status).toBe(200)
    const dong = canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent] PATCH nhan: thêm nhãn hệ thống'))
    expect(dong).toHaveLength(1)
    expect(String(dong[0][0])).toContain('nguon')
    canhBao.mockClear()
    // Gỡ wiki trên trang đã có nguon: gỡ CẢ nguon mới bị chặn — chỉ gỡ wiki
    // thì qua. Không thêm nhãn hệ thống nào (nguon giữ nguyên) nên không warn.
    expect((await patch(id, { nhan: ['nguon'] })).status).toBe(200)
    expect(await nhanCua(id)).toEqual(['nguon'])
    expect(canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent]'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  it('gửi lại đúng mảng cũ (có wiki, có nguon) → 200, không warn', async () => {
    const id = await tao(['Wiki', 'nguon'])
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await patch(id, { nhan: ['wiki', 'NGUON'] })).status).toBe(200)
    expect(canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent]'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  it('PATCH title kèm nhan bị chặn → 403 và title CŨNG không đổi (không ghi từng phần)', async () => {
    const id = await tao(['nguon'])
    expect((await patch(id, { title: 'Mới', nhan: null })).status).toBe(403)
    const meta = (await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()).meta
    expect(meta.title).toBe('Trang')
  })

  it('thứ tự: 404 trang lạ trước 403; 400 body hỏng trước 403; body chỉ có chapNhanGhiDe → 400', async () => {
    expect((await patch('khong-co', { nhan: ['wiki'] })).status).toBe(404)
    const id = await tao()
    expect((await patch(id, { nhan: ['wiki', 'WIKI'] })).status).toBe(400)
    // Cờ không phải "một trường" — gate "ít nhất một trường" không đổi.
    expect((await patch(id, { chapNhanGhiDe: true })).status).toBe(400)
  })
})

describe('trangThaiBai + seo qua agent API', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']

  beforeEach(async () => {
    ;({ app, hocuspocus, coKeyAlice } = await dungApp())
  })
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const jsonHeaders = () => ({ ...coKeyAlice, 'content-type': 'application/json' })

  it('POST tạo trang với 2 trường → GET pages trả lại đúng', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        title: 'Bài từ overlay', trangThaiBai: 'y_tuong',
        seo: { title: 'SEO', tags: ['blog'] },
      }),
    })
    expect(tao.status).toBe(201)
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    expect(pages[0].trangThaiBai).toBe('y_tuong')
    expect(pages[0].seo).toEqual({ title: 'SEO', tags: ['blog'] })
  })

  it('POST/PATCH từ chối giá trị lạ và vượt trần → 400', async () => {
    const xau = [
      { title: 'A', trangThaiBai: 'xong' },
      { title: 'A', seo: { title: 'x'.repeat(71) } },
      { title: 'A', seo: { description: 'x'.repeat(201) } },
      { title: 'A', seo: { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) } },
      { title: 'A', seo: { tuKhoa: ['x'.repeat(51)] } },
      { title: 'A', seo: ['mang'] },
    ]
    for (const body of xau) {
      const res = await app.request('/api/agent/pages', {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify(body),
      })
      expect(res.status, JSON.stringify(body)).toBe(400)
    }
  })

  // WHY: ca "vượt trần → 400" ngay trên chỉ đo `TRAN + 1`, tức nửa TRÊN của
  // bất đẳng thức. Đo bằng đột biến: đổi `v.length <= tran` thành `<` trong
  // `chuoiSeoHopLe` thì toàn bộ suite server vẫn XANH — giá trị đúng bằng trần
  // bị 400 oan mà không gì đỏ, và nó lệch luôn khỏi client (nơi 70 hợp lệ).
  it('ĐÚNG BẰNG trần được nhận — neo nửa dưới của bất đẳng thức', async () => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        title: 'Đúng trần',
        seo: {
          title: 'x'.repeat(70),
          description: 'y'.repeat(200),
          tags: Array.from({ length: 10 }, (_, i) => `t${i}`),
          tuKhoa: ['z'.repeat(50)],
        },
      }),
    })
    expect(res.status).toBe(201)
  })

  // Mirror `kiemTraSeoBai`: phần tử rỗng trong tags/tuKhoa bị client từ chối
  // ("không được có mục rỗng"). Bỏ `m.length > 0` khỏi `mangSeoHopLe` thì
  // server nhận, và agent ghi được thứ mà panel SEO sau đó chặn MỌI lượt ghi.
  it('mục rỗng trong tags/tuKhoa → 400 (mirror client, không chỉ trần)', async () => {
    for (const seo of [{ tags: ['ok', ''] }, { tuKhoa: [''] }]) {
      const res = await app.request('/api/agent/pages', {
        method: 'POST', headers: jsonHeaders(),
        body: JSON.stringify({ title: 'A', seo }),
      })
      expect(res.status, JSON.stringify(seo)).toBe(400)
    }
  })

  // `locSeo` lọc đúng 4 field hợp đồng trước khi đưa vào bundle. Không ca nào
  // chạm tới nó: thay bằng `(s) => ({ ...s })` thì suite vẫn xanh, trong khi
  // key lạ từ body JSON ngoài đi thẳng vào CRDT của người dùng.
  it('field lạ trong seo bị lược, không lọt vào CRDT', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        title: 'Có rác', seo: { title: 'Sạch', racLa: 1, __proto__: 'x' },
      }),
    })
    expect(tao.status).toBe(201)
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    expect(pages[0].seo).toEqual({ title: 'Sạch' })
  })

  it('PATCH chỉ trangThaiBai (không title/icon) hợp lệ; null gỡ field; body rỗng vẫn 400', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai1', title: 'Bài', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
      trangThaiBai: 'san_sang',
    })
    const doi = await app.request('/api/agent/pages/bai1', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ trangThaiBai: 'da_dang' }),
    })
    expect(doi.status).toBe(200)
    const go = await app.request('/api/agent/pages/bai1', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ trangThaiBai: null }),
    })
    expect(go.status).toBe(200)
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    expect(pages[0].trangThaiBai).toBeUndefined()
    const rong = await app.request('/api/agent/pages/bai1', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({}),
    })
    expect(rong.status).toBe(400)
  })

  it('PATCH nhận go_dang và da_go — blog và dispatcher gạt được hai trạng thái gỡ', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai1', title: 'Bài', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
      trangThaiBai: 'san_sang',
    })
    const patch = (body: object) => app.request('/api/agent/pages/bai1', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(body),
    })
    // Đường thật: bài da_dang → nút "Gỡ" ở blog PATCH go_dang → dispatcher PATCH da_go.
    expect((await patch({ trangThaiBai: 'da_dang' })).status).toBe(200)
    expect((await patch({ trangThaiBai: 'go_dang' })).status).toBe(200)
    const res = await app.request('/api/agent/pages', { headers: jsonHeaders() })
    const { pages } = (await res.json()) as { pages: { id: string; trangThaiBai?: string }[] }
    expect(pages.find((p) => p.id === 'bai1')?.trangThaiBai).toBe('go_dang')
    // Cùng request với ghi chú, như dispatcher luôn làm khi chốt (agent-api.md "Năm điều").
    expect((await patch({ trangThaiBai: 'da_go', ghiChuPhatHanh: 'đã gỡ 1 đích lúc 05/09 21:00' })).status).toBe(200)
    const res2 = await app.request('/api/agent/pages', { headers: jsonHeaders() })
    const { pages: pages2 } = (await res2.json()) as { pages: { id: string; trangThaiBai?: string }[] }
    expect(pages2.find((p) => p.id === 'bai1')?.trangThaiBai).toBe('da_go')
  })

  it('PATCH seo hợp lệ → GET đọc lại đúng; seo:null gỡ field; chuỗi rỗng vẫn hợp lệ (mirror client)', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai3', title: 'Bài SEO', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
    })
    const ghi = await app.request('/api/agent/pages/bai3', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ seo: { title: 'Tiêu đề SEO', tags: ['a', 'b'] } }),
    })
    expect(ghi.status).toBe(200)
    let res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    let { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    expect(pages[0].seo).toEqual({ title: 'Tiêu đề SEO', tags: ['a', 'b'] })

    // Chuỗi rỗng KHÔNG bị từ chối — kiemTraSeoBai phía client chỉ kiểm trần,
    // serializeSeoBai tự bỏ field rỗng khi ghi. Đồng thời khoá: sau
    // patch này field `seo` phải VẮNG MẶT ở GET, không chỉ status 200 (chỉ
    // assert status thì không bắt được server im lặng giữ lại rác).
    const rong = await app.request('/api/agent/pages/bai3', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ seo: { title: '' } }),
    })
    expect(rong.status).toBe(200)
    res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    ;({ pages } = (await res.json()) as { pages: Record<string, unknown>[] })
    expect(pages[0].seo).toBeUndefined()

    // Ghi lại một khối có dữ liệu rồi PATCH `{}` (mọi trường rỗng ruột, không
    // chỉ title rỗng) — cùng ngữ nghĩa "xoá khối" như trên.
    await app.request('/api/agent/pages/bai3', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ seo: { title: 'Còn nữa' } }),
    })
    const rongRuot = await app.request('/api/agent/pages/bai3', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ seo: {} }),
    })
    expect(rongRuot.status).toBe(200)
    res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    ;({ pages } = (await res.json()) as { pages: Record<string, unknown>[] })
    expect(pages[0].seo).toBeUndefined()

    const go = await app.request('/api/agent/pages/bai3', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ seo: null }),
    })
    expect(go.status).toBe(200)
    res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    ;({ pages } = (await res.json()) as { pages: Record<string, unknown>[] })
    expect(pages[0].seo).toBeUndefined()
  })

  it('POST/PATCH dichPhatHanh + ghiChuPhatHanh: ghi rồi GET đọc lại; null và [] gỡ; whitelist trả ra', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        title: 'Bài nhiều đích', trangThaiBai: 'san_sang',
        dichPhatHanh: ['blog-a', 'blog-b'], ghiChuPhatHanh: 'chưa chạy',
      }),
    })
    expect(tao.status).toBe(201)
    const { id } = (await tao.json()) as { id: string }
    let res = await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })
    let { meta } = (await res.json()) as { meta: Record<string, unknown> }
    expect(meta.dichPhatHanh).toEqual(['blog-a', 'blog-b'])
    expect(meta.ghiChuPhatHanh).toBe('chưa chạy')

    // Request thật của dispatcher lúc nhận việc — trạng thái + ghi chú CÙNG lượt.
    const nhan = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ trangThaiBai: 'dang_dang', ghiChuPhatHanh: 'blog-a ⏳ lượt 1/3' }),
    })
    expect(nhan.status).toBe(200)
    res = await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })
    ;({ meta } = (await res.json()) as { meta: Record<string, unknown> })
    expect(meta.trangThaiBai).toBe('dang_dang')
    expect(meta.ghiChuPhatHanh).toBe('blog-a ⏳ lượt 1/3')
    expect(meta.dichPhatHanh).toEqual(['blog-a', 'blog-b']) // PATCH không đụng field không gửi

    // Body CHỈ có một trường mới vẫn qua gate "ít nhất một trường".
    const chiDich = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ dichPhatHanh: [] }),
    })
    expect(chiDich.status).toBe(200)
    const goGhiChu = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ ghiChuPhatHanh: null }),
    })
    expect(goGhiChu.status).toBe(200)
    res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    const trang = pages.find((p) => p.id === id)!
    expect(trang.dichPhatHanh).toBeUndefined()
    expect(trang.ghiChuPhatHanh).toBeUndefined()
    expect(trang.trangThaiBai).toBe('dang_dang')
  })

  it('POST/PATCH tomTat: ghi rồi GET đọc lại; lộ ở /pages, /pages/:id, /search; null gỡ; "" gỡ; thiếu trường giữ', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        title: 'Hàng rào sở hữu', nhan: ['wiki'],
        tomTat: '  Vì sao PUT chỉ lên trang\n\nnhãn wiki.  ',
      }),
    })
    expect(tao.status).toBe(201)
    const { id } = (await tao.json()) as { id: string }
    // Server chuẩn hoá TRƯỚC khi ghi: gộp xuống dòng, trim.
    const mot = (await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }
    expect(mot.meta.tomTat).toBe('Vì sao PUT chỉ lên trang nhãn wiki.')
    const ds = (await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    expect(ds.pages.find((p) => p.id === id)!.tomTat).toBe('Vì sao PUT chỉ lên trang nhãn wiki.')
    const tim = (await (await app.request('/api/agent/search?q=hàng rào', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    expect(tim.pages[0].tomTat).toBe('Vì sao PUT chỉ lên trang nhãn wiki.')

    // PATCH chỉ một trường vẫn qua gate "ít nhất một trường"; field khác giữ nguyên.
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ tomTat: 'Câu mới.' }),
    })).status).toBe(200)
    let meta = ((await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }).meta
    expect(meta.tomTat).toBe('Câu mới.')
    expect(meta.nhan).toEqual(['wiki'])

    // Thiếu trường = giữ nguyên.
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ title: 'Đổi tên' }),
    })).status).toBe(200)
    meta = ((await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }).meta
    expect(meta.tomTat).toBe('Câu mới.')

    // null gỡ.
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ tomTat: null }),
    })).status).toBe(200)
    meta = ((await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }).meta
    expect(meta.tomTat).toBeUndefined()

    // "" (và chuỗi toàn khoảng trắng) qua PATCH = gỡ — quy ước "rỗng = xoá" có ý thức, khớp ghiChuPhatHanh.
    await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ tomTat: 'Lại có.' }),
    })
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ tomTat: '   ' }),
    })).status).toBe(200)
    meta = ((await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }).meta
    expect(meta.tomTat).toBeUndefined()
  })

  it('POST/PATCH henDang + ngonNguGoc: write, read back on /pages, /pages/:id, /search; null clears on PATCH; invalid → 400', async () => {
    const lay = async (id: string) =>
      ((await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }).meta
    const patch = (id: string, body: unknown) => app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(body),
    })
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Hẹn đăng xyz', henDang: '2026-11-17T13:00:00Z', ngonNguGoc: 'en' }),
    })
    expect(tao.status).toBe(201)
    const { id } = (await tao.json()) as { id: string }
    const ds = (await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    const trang = ds.pages.find((p) => p.id === id)!
    expect(trang.henDang).toBe('2026-11-17T13:00:00Z')
    expect(trang.ngonNguGoc).toBe('en')
    const mot = await lay(id)
    expect(mot.henDang).toBe('2026-11-17T13:00:00Z')
    expect(mot.ngonNguGoc).toBe('en')
    const tim = (await (await app.request('/api/agent/search?q=xyz', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    expect(tim.pages[0].henDang).toBe('2026-11-17T13:00:00Z')
    expect(tim.pages[0].ngonNguGoc).toBe('en')

    // henDang alone passes the "at least one field" gate and leaves ngonNguGoc alone.
    expect((await patch(id, { henDang: '2026-11-18T13:00:00Z' })).status).toBe(200)
    expect((await lay(id)).henDang).toBe('2026-11-18T13:00:00Z')
    expect((await lay(id)).ngonNguGoc).toBe('en')
    // The millis form is stored as sent, not re-serialised through toISOString.
    expect((await patch(id, { henDang: '2026-11-18T13:00:00.5Z' })).status).toBe(200)
    expect((await lay(id)).henDang).toBe('2026-11-18T13:00:00.5Z')
    expect((await patch(id, { henDang: '2026-11-18T13:00:00Z' })).status).toBe(200)

    // Invalid values never reach the doc. `''` is a 400, not a clear (unlike tomTat): only null clears.
    for (const xau of [
      { henDang: '2026-11-17T20:00+07:00' }, { henDang: '2026-11-17T13:00:00' }, { henDang: '2026-13-17T13:00:00Z' },
      { henDang: '2026-02-30T13:00:00Z' }, { henDang: '2026-04-31T00:00:00Z' }, { henDang: '2026-11-17T24:00:00Z' },
      { henDang: 5 }, { henDang: '' }, { ngonNguGoc: 'fr' }, { ngonNguGoc: 1 }, { ngonNguGoc: '' },
    ]) {
      const r = await patch(id, xau)
      expect(r.status, JSON.stringify(xau)).toBe(400)
      expect(((await r.json()) as { error: string }).error).toBe('invalid_body')
    }
    expect((await lay(id)).henDang).toBe('2026-11-18T13:00:00Z')

    expect((await patch(id, { henDang: null })).status).toBe(200)
    expect((await patch(id, { ngonNguGoc: null })).status).toBe(200)
    const sau = await lay(id)
    expect(sau.henDang).toBeUndefined()
    expect(sau.ngonNguGoc).toBeUndefined()

    // POST: null is absent, not a clear command.
    const taoNull = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Không hẹn', henDang: null, ngonNguGoc: null }),
    })
    expect(taoNull.status).toBe(201)
    const meta2 = await lay(((await taoNull.json()) as { id: string }).id)
    expect(meta2.henDang).toBeUndefined()
    expect(meta2.ngonNguGoc).toBeUndefined()
    // POST with an invalid value is a 400.
    for (const xau of [{ henDang: '2026-11-17T20:00+07:00' }, { henDang: '' }, { ngonNguGoc: 'fr' }]) {
      const r = await app.request('/api/agent/pages', {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ title: 'x', ...xau }),
      })
      expect(r.status, JSON.stringify(xau)).toBe(400)
    }
  })

  it.each([
    [{ tomTat: 'x'.repeat(201) }, 'tóm tắt quá 200 ký tự'],
    [{ tomTat: 'x'.repeat(150) + '\n\n' + 'y'.repeat(60) }, 'quá 200 SAU khi gộp khoảng trắng (150 + 1 + 60)'],
    [{ tomTat: 7 }, 'tóm tắt sai kiểu'],
    [{ tomTat: ['a'] }, 'tóm tắt là mảng'],
  ])('PATCH %j → 400 (%s)', async (body, _viSao) => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'trang-tom-tat', title: 'x', order: 0, createdAt: '2026-09-09T00:00:00.000Z',
    })
    const res = await app.request('/api/agent/pages/trang-tom-tat', {
      // Kèm một trường HỢP LỆ (title) để 400 buộc phải đến từ validate
      // `tomTat`, không phải "trùng hợp" từ gate "ít nhất một trường" khi
      // body chỉ có đúng một khoá `tomTat` (xem finding review — nếu bỏ hẳn
      // hỗ trợ tomTat, body chỉ-có-tomTat vẫn rơi vào gate đó và vẫn 400,
      // ca test xanh rỗng ruột).
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ title: 'x', ...body }),
    })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalid_body')
  })

  it.each([
    [{ tomTat: 'x'.repeat(201) }, 'quá 200'],
    [{ tomTat: '   \n ' }, 'toàn khoảng trắng — POST không có nghĩa "gỡ"'],
    [{ tomTat: null }, 'null ở POST không hợp lệ'],
    [{ tomTat: 7 }, 'sai kiểu'],
  ])('POST %j → 400 (%s), không tạo trang', async (them, _viSao) => {
    const truoc = ((await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()) as { pages: unknown[] }).pages.length
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ title: 'x', ...them }),
    })
    expect(res.status).toBe(400)
    const sau = ((await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()) as { pages: unknown[] }).pages.length
    expect(sau).toBe(truoc)
  })

  it('tomTat đúng 200 ký tự sau chuẩn hoá vẫn hợp lệ (biên trên bao gồm)', async () => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'x', tomTat: '  ' + 'a'.repeat(200) + '  ' }),
    })
    expect(res.status).toBe(201)
    // Kiểm ĐỘ DÀI GIÁ TRỊ ĐÃ LƯU, không chỉ status — ca trước chỉ đo 201 nên
    // đột biến `<` thành `<=` (hay `slice(0, 199)`) ở gate vẫn xanh rỗng ruột.
    const { id } = (await res.json()) as { id: string }
    const doc = await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })
    const { meta } = (await doc.json()) as { meta: Record<string, unknown> }
    expect((meta.tomTat as string).length).toBe(200)
  })

  it('PATCH tomTat đúng 200 ký tự sau chuẩn hoá vẫn hợp lệ (biên trên bao gồm)', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'trang-tom-tat-bien', title: 'x', order: 0, createdAt: '2026-09-09T00:00:00.000Z',
    })
    const res = await app.request('/api/agent/pages/trang-tom-tat-bien', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ tomTat: '  ' + 'b'.repeat(200) + '  ' }),
    })
    expect(res.status).toBe(200)
    const doc = await app.request('/api/agent/pages/trang-tom-tat-bien', { headers: coKeyAlice })
    const { meta } = (await doc.json()) as { meta: Record<string, unknown> }
    expect((meta.tomTat as string).length).toBe(200)
  })

  it.each([
    [{ dichPhatHanh: ['Blog-A'] }, 'tên có chữ hoa'],
    [{ dichPhatHanh: ['a', 'a'] }, 'tên trùng'],
    [{ dichPhatHanh: 'blog-a' }, 'chuỗi thay vì mảng'],
    [{ dichPhatHanh: Array.from({ length: 11 }, (_, i) => `d${i}`) }, 'quá 10 mục'],
    [{ dichPhatHanh: ['x'.repeat(51)] }, 'mục quá 50 ký tự'],
    [{ ghiChuPhatHanh: 'x'.repeat(501) }, 'ghi chú quá 500'],
    [{ ghiChuPhatHanh: 7 }, 'ghi chú sai kiểu'],
    [{ dichPhatHanh: [123] }, 'phần tử là số'],
    [{ dichPhatHanh: [['a']] }, 'phần tử là mảng lồng'],
  ])('PATCH %j → 400 (%s)', async (body, _viSao) => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai-dich', title: 'x', order: 0, createdAt: '2026-09-02T00:00:00.000Z',
    })
    const res = await app.request('/api/agent/pages/bai-dich', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(body),
    })
    expect(res.status).toBe(400)
  })

  it('PATCH TRỘN tomTat + nhan trong MỘT request → cả hai đều lưu đúng', async () => {
    // Khuôn bug lịch sử của repo: ba tầng test xanh vì thiếu đúng một ca TRỘN.
    // `suaMetaUpdate` gọi `setTomTat` rồi `setNhan` trong cùng lượt ghi; ca này
    // khoá việc hai lệnh không giẫm lên nhau (và không ai gộp chúng lại sau này).
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Trộn', nhan: ['wiki'] }),
    })
    const { id } = (await tao.json()) as { id: string }
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ tomTat: 'Cả hai cùng lượt.', nhan: ['wiki', 'Kế hoạch'] }),
    })).status).toBe(200)
    const meta = ((await (await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }).meta
    expect(meta.tomTat).toBe('Cả hai cùng lượt.')
    expect(meta.nhan).toEqual(['wiki', 'Kế hoạch'])
  })

  it('PATCH nhan THÊM nhãn hệ thống wiki không cờ → 403, không cảnh báo (gate chặn trước)', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Của người', nhan: ['nguon'] }),
    })
    const { id } = (await tao.json()) as { id: string }
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const res = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ nhan: ['nguon', 'WIKI'] }),
    })
    expect(res.status).toBe(403)
    expect(canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent]'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  it('PATCH nhan THÊM nhãn hệ thống wiki + chapNhanGhiDe: true → 200 và console.warn nêu id, nhãn cũ', async () => {
    // Tự gắn `wiki` rồi PUT bình thường là đường leo thang RẺ HƠN `chapNhanGhiDe`
    // (một PATCH, không cờ, không 403), mà quy trình Triage lại biến PATCH `nhan`
    // lên trang của người thành thao tác thường quy — nhật ký phải thấy được cả
    // đường có cờ này (gate thật, không cờ, là ca ngay trên).
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Của người', nhan: ['nguon'] }),
    })
    const { id } = (await tao.json()) as { id: string }
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({ nhan: ['nguon', 'WIKI'], chapNhanGhiDe: true }),
    })).status).toBe(200)
    const dong = canhBao.mock.calls.filter((c) => String(c[0]).startsWith('[agent] chapNhanGhiDe: PATCH nhan'))
    expect(dong).toHaveLength(1)
    expect(String(dong[0][0])).toContain(id)
    expect(String(dong[0][0])).toContain('nguon')
    canhBao.mockRestore()
  })

  it('PATCH nhan gửi lại nhãn ĐÃ CÓ (kể cả wiki) KHÔNG cảnh báo — Triage không làm loãng log', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Trang wiki', nhan: ['wiki'] }),
    })
    const { id } = (await tao.json()) as { id: string }
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ nhan: ['wiki', 'luu-tru'] }),
    })).status).toBe(200)
    expect(canhBao.mock.calls.filter((c) => String(c[0]).includes('nhãn hệ thống'))).toHaveLength(0)
    canhBao.mockRestore()
  })

  it('POST/PATCH nhan: ghi rồi GET đọc lại (đã chuẩn hoá); null và [] gỡ; whitelist trả ra', async () => {
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Trang có nhãn', nhan: [' Kế  hoạch ', 'Blog'] }),
    })
    expect(tao.status).toBe(201)
    const { id } = (await tao.json()) as { id: string }
    let res = await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })
    let { meta } = (await res.json()) as { meta: Record<string, unknown> }
    expect(meta.nhan).toEqual(['Kế hoạch', 'Blog'])

    const doi = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ nhan: ['Ý tưởng'] }),
    })
    expect(doi.status).toBe(200)
    res = await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })
    ;({ meta } = (await res.json()) as { meta: Record<string, unknown> })
    expect(meta.nhan).toEqual(['Ý tưởng']) // PATCH thay TOÀN PHẦN như dichPhatHanh

    const go = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ nhan: null }),
    })
    expect(go.status).toBe(200)
    res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    expect(pages.find((p) => p.id === id)!.nhan).toBeUndefined()

    const goRong = await app.request(`/api/agent/pages/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ nhan: [] }),
    })
    expect(goRong.status).toBe(200)
    res = await app.request(`/api/agent/pages/${id}`, { headers: coKeyAlice })
    ;({ meta } = (await res.json()) as { meta: Record<string, unknown> })
    expect(meta.nhan).toBeUndefined() // [] gỡ field giống hệt null
  })

  it('GET /pages?nhan= lọc không phân biệt hoa/thường, không bỏ dấu; nhãn lạ → []', async () => {
    for (const [id, nhan] of [['t1', ['Kế hoạch']], ['t2', ['kế hoạch', 'Blog']], ['t3', ['ke hoach']]] as const) {
      await seedTrang(hocuspocus, 'alice', {
        id, title: id, order: 0, createdAt: '2026-09-06T00:00:00.000Z', nhan: [...nhan],
      })
    }
    let res = await app.request('/api/agent/pages?nhan=K%E1%BA%BF%20HO%E1%BA%A0CH', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    let { pages } = (await res.json()) as { pages: { id: string }[] }
    expect(pages.map((p) => p.id).sort()).toEqual(['t1', 't2'])
    res = await app.request('/api/agent/pages?nhan=ke%20hoach', { headers: coKeyAlice })
    ;({ pages } = (await res.json()) as { pages: { id: string }[] })
    expect(pages.map((p) => p.id)).toEqual(['t3'])
    res = await app.request('/api/agent/pages?nhan=khong-co', { headers: coKeyAlice })
    ;({ pages } = (await res.json()) as { pages: { id: string }[] })
    expect(pages).toEqual([])
    // Docs cam kết: `?nhan=` rỗng hoặc toàn khoảng trắng = KHÔNG lọc (mọi trang),
    // không phải "lọc ra rỗng". Xoá nhánh `k === ''` ở route thì hai assert này đỏ.
    for (const q of ['', '%20%20']) {
      res = await app.request(`/api/agent/pages?nhan=${q}`, { headers: coKeyAlice })
      expect(res.status).toBe(200)
      ;({ pages } = (await res.json()) as { pages: { id: string }[] })
      expect(pages.map((p) => p.id).sort()).toEqual(['t1', 't2', 't3'])
    }
  })

  it.each([
    [{ nhan: 'Blog' }, 'chuỗi thay vì mảng'],
    [{ nhan: ['a', ' A '] }, 'trùng không phân biệt hoa/thường'],
    [{ nhan: ['', 'a'] }, 'nhãn rỗng'],
    [{ nhan: ['   '] }, 'nhãn toàn khoảng trắng'],
    [{ nhan: Array.from({ length: 21 }, (_, i) => `n${i}`) }, 'quá 20 nhãn'],
    [{ nhan: ['x'.repeat(41)] }, 'nhãn quá 40 ký tự'],
    [{ nhan: [7] }, 'phần tử là số'],
  ])('PATCH nhan %j → 400 (%s)', async (body, _viSao) => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'trang-nhan', title: 'x', order: 0, createdAt: '2026-09-06T00:00:00.000Z',
    })
    const res = await app.request('/api/agent/pages/trang-nhan', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(body),
    })
    expect(res.status).toBe(400)
    const tao = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ title: 'x', ...body }),
    })
    expect(tao.status).toBe(400)
  })

  it('PATCH chỉ có nhan qua gate "ít nhất một trường"; hằng trần server khớp app', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'trang-chi-nhan', title: 'x', order: 0, createdAt: '2026-09-06T00:00:00.000Z',
    })
    const res = await app.request('/api/agent/pages/trang-chi-nhan', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ nhan: ['Blog'] }),
    })
    expect(res.status).toBe(200)
    const doc = await (await app.request('/api/agent/pages/trang-chi-nhan', { headers: coKeyAlice })).json()
    expect((doc as { meta: Record<string, unknown> }).meta.nhan).toEqual(['Blog'])

    expect(TRAN_NHAN_MANG).toBe(20)
    expect(TRAN_NHAN_MUC).toBe(40)
  })

  // Bản POST của `it.each` PATCH ngay trên. Hai đường là hai khối lệnh RIÊNG
  // (`agentApi.ts` validate ở POST và ở PATCH tách biệt), nên ca PATCH không
  // giữ được POST: xoá hai dòng validate ở POST mà mọi test vẫn xanh thì một
  // `dichPhatHanh` dạng CHUỖI lọt qua cast rồi bị `[...]` của `upsertPageMeta`
  // trải thành mảng ký tự — mỗi ký tự là một tên đích hợp dạng.
  it.each([
    [{ dichPhatHanh: ['Blog-A'] }, 'tên có chữ hoa'],
    [{ dichPhatHanh: ['a', 'a'] }, 'tên trùng'],
    [{ dichPhatHanh: 'blog-a' }, 'chuỗi thay vì mảng'],
    [{ dichPhatHanh: Array.from({ length: 11 }, (_, i) => `d${i}`) }, 'quá 10 mục'],
    [{ dichPhatHanh: ['x'.repeat(51)] }, 'mục quá 50 ký tự'],
    [{ dichPhatHanh: [123] }, 'phần tử là số'],
    [{ ghiChuPhatHanh: 'x'.repeat(501) }, 'ghi chú quá 500'],
    [{ ghiChuPhatHanh: 7 }, 'ghi chú sai kiểu'],
  ])('POST %j → 400 (%s)', async (phanThua, _viSao) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ title: 'Bài đích hỏng', ...phanThua }),
    })
    expect(res.status).toBe(400)
  })

  it('biên ĐÚNG BẰNG trần được nhận: 10 đích, tên 50 ký tự, ghi chú 500', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai-bien', title: 'x', order: 0, createdAt: '2026-09-02T00:00:00.000Z',
    })
    const res = await app.request('/api/agent/pages/bai-bien', {
      method: 'PATCH', headers: jsonHeaders(),
      body: JSON.stringify({
        dichPhatHanh: [...Array.from({ length: 9 }, (_, i) => `d${i}`), 'x'.repeat(50)],
        ghiChuPhatHanh: 'g'.repeat(500),
      }),
    })
    expect(res.status).toBe(200)
  })

  // Khoá lớp lỗi GET→PUT huỷ dữ liệu, áp cho `seo`: PATCH KHÔNG merge
  // từng trường — trường không gửi lại trong lượt PATCH sau bị xoá theo, dù
  // lượt trước đã ghi. Đây là ngữ nghĩa documented ở agent-api.md + SKILL.md,
  // ca này khoá hành vi để không âm thầm đổi thành merge.
  it('PATCH seo THAY CẢ KHỐI: trường không gửi lại trong lượt PATCH sau bị xoá, không merge', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai5', title: 'Bài', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
    })
    const patch = (body: object) => app.request('/api/agent/pages/bai5', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(body),
    })
    expect((await patch({ seo: { title: 'A', tags: ['x'] } })).status).toBe(200)
    expect((await patch({ seo: { title: 'B' } })).status).toBe(200)

    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    const seo = pages[0].seo as Record<string, unknown>
    expect(seo.title).toBe('B')
    expect('tags' in seo).toBe(false)
  })

  it('PATCH từ chối trangThaiBai lạ và seo vượt trần → 400', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai4', title: 'Bài', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
    })
    const patch = (body: object) => app.request('/api/agent/pages/bai4', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(body),
    })
    expect((await patch({ trangThaiBai: 'xong-roi' })).status).toBe(400)
    expect((await patch({ seo: { title: 'x'.repeat(71) } })).status).toBe(400)
  })

  it('chuỗi seo rác trong CRDT không làm GET nổ — trang trả về không có seo', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'bai2', title: 'Rác', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
    })
    const conn = await hocuspocus.openDirectConnection('alice/workspace')
    await conn.transact((d) => {
      d.getMap<Y.Map<unknown>>('pages').get('bai2')?.set('seo', '{khong phai json')
    })
    await conn.disconnect()
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    const { pages } = (await res.json()) as { pages: Record<string, unknown>[] }
    expect(pages[0].seo).toBeUndefined()
  })

  // Dispatcher đọc vắng `henDang` là "đăng ngay": giá trị hỏng trong CRDT phải lộ
  // ra thành cờ để dispatcher chuyển `loi_dang`, không được im lặng như `seo` rác.
  it('henDang rác trong CRDT → henDangLoi: true, không henDang, trên /pages, /pages/:id, /search, /backlinks', async () => {
    await seedTrang(hocuspocus, 'alice', {
      id: 'dichHen', title: 'Đích', order: 0, createdAt: '2026-11-12T00:00:00.000Z',
    })
    await seedTrang(hocuspocus, 'alice', {
      id: 'baiHen', title: 'Hẹn hỏng qwz', order: 1, createdAt: '2026-11-12T00:00:00.000Z',
      trangThaiBai: 'san_sang', lienKet: ['dichHen'],
    })
    await seedTrang(hocuspocus, 'alice', {
      id: 'baiTot', title: 'Hẹn tốt qwz', order: 2, createdAt: '2026-11-12T00:00:00.000Z',
      henDang: '2026-11-17T13:00:00Z',
    })
    const conn = await hocuspocus.openDirectConnection('alice/workspace')
    await conn.transact((d) => {
      d.getMap<Y.Map<unknown>>('pages').get('baiHen')?.set('henDang', '2026-02-30T13:00:00Z')
    })
    await conn.disconnect()

    const kiem = (m: Record<string, unknown> | undefined, noi: string) => {
      expect(m?.henDangLoi, noi).toBe(true)
      expect(m && 'henDang' in m, noi).toBe(false)
    }
    const ds = (await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    kiem(ds.pages.find((p) => p.id === 'baiHen'), '/pages')
    // Trang hợp lệ / không hẹn không mọc cờ.
    const tot = ds.pages.find((p) => p.id === 'baiTot')!
    expect(tot.henDang).toBe('2026-11-17T13:00:00Z')
    expect('henDangLoi' in tot).toBe(false)
    expect('henDangLoi' in ds.pages.find((p) => p.id === 'dichHen')!).toBe(false)

    const mot = (await (await app.request('/api/agent/pages/baiHen', { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }
    kiem(mot.meta, '/pages/:id')
    const tim = (await (await app.request('/api/agent/search?q=qwz', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    kiem(tim.pages.find((p) => p.id === 'baiHen'), '/search')
    const bl = (await (await app.request('/api/agent/pages/dichHen/backlinks', { headers: coKeyAlice })).json()) as { pages: Record<string, unknown>[] }
    kiem(bl.pages.find((p) => p.id === 'baiHen'), '/backlinks')

    // Ghi lại giá trị hợp lệ qua PATCH gỡ cờ.
    const r = await app.request('/api/agent/pages/baiHen', {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ henDang: '2026-11-18T13:00:00Z' }),
    })
    expect(r.status).toBe(200)
    const sau = (await (await app.request('/api/agent/pages/baiHen', { headers: coKeyAlice })).json()) as { meta: Record<string, unknown> }
    expect(sau.meta.henDang).toBe('2026-11-18T13:00:00Z')
    expect('henDangLoi' in sau.meta).toBe(false)
  })
})

describe('fail-soft và xác nhận persist', () => {
  afterEach(async () => {
    await collabServer?.destroy()
    collabServer = null
    rmSync(dir, { recursive: true, force: true })
  })

  const taoBody = (co: Record<string, string>) => ({
    method: 'POST', headers: { ...co, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Trang mới' }),
  })

  // Hocuspocus bọc đường persist trong catch chỉ log rồi `return` (không
  // rethrow), nên `disconnect()` resolve bình thường dù Postgres chết. Doc còn
  // trong RAM nên GET sau đó vẫn trả đúng — trang chỉ biến mất ở lần restart
  // kế tiếp. Không xác nhận lại thì agent nhận 201 cho một lượt ghi đã mất.
  it('store Postgres hỏng → 503 store_failed, KHÔNG phải 201', async () => {
    const { app, coKeyAlice } = await dungApp({ storeHong: true })
    const res = await app.request('/api/agent/pages', taoBody(coKeyAlice))
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('store_failed')
  })

  // Nhánh fail-soft của lượt cập nhật `lienKet` (nội dung đã ghi xong, chỉ lượt
  // ghi workspace hỏng): chỉ mục là DẪN XUẤT nên nội dung vẫn là chân lý và
  // route trả 200 — nhưng nếu nhánh này im lặng hoàn toàn thì lỗi hạ tầng biến
  // mất không dấu vết, đúng lớp "201 giả" mà file này đã phòng ở các ca trên.
  it('ghi nội dung xong nhưng cập nhật lienKet hỏng → vẫn 200, có cảnh báo, chỉ mục KHÔNG đổi', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const dich = await (await app.request('/api/agent/pages', taoBody(coKeyAlice))).json()
    const nguon = await (await app.request('/api/agent/pages', taoBody(coKeyAlice))).json()
    hong.storeWsHong = true
    const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const res = await app.request(`/api/agent/pages/${nguon.id}/append`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: `Xem [x](?page=${dich.id})` }),
    })
    expect(res.status).toBe(200)
    // Chốt cả NỘI DUNG cảnh báo: đếm trần thì một dòng log của Hocuspocus cũng
    // làm ca này xanh mà nhánh fail-soft của route vẫn có thể đang im lặng.
    expect(canhBao.mock.calls.flat().join(' ')).toContain('lienKet')
    canhBao.mockRestore()

    hong.storeWsHong = false
    // Nội dung ĐÃ ghi (chân lý), nhưng chỉ mục thì chưa — đúng cái hook client
    // sẽ tự chữa khi có người mở trang.
    const noiDung = await (await app.request(`/api/agent/pages/${nguon.id}`, { headers: coKeyAlice })).json()
    expect(noiDung.markdown).toContain(`?page=${dich.id}`)
    expect(noiDung.meta.lienKet).toBeUndefined()
  })

  it('store hỏng ở append của trang ĐANG tồn tại → 503, không phải 200', async () => {
    // `taoCollab` đọc cờ mỗi lần store chạy, nên bật hỏng SAU khi trang đã tạo
    // xong: tách hẳn ca "ghi thất bại" khỏi ca "trang không tồn tại".
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const { id } = await (await app.request('/api/agent/pages', taoBody(coKeyAlice))).json()
    hong.storeHong = true
    const res = await app.request(`/api/agent/pages/${id}/append`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Đoạn thêm' }),
    })
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('store_failed')
  })

  // POST ghi ở HAI doc. Trước đây meta commit trước, nên lỗi ở bước ghi nội
  // dung để lại một trang rỗng trong sidebar mà agent không có route nào xoá —
  // mỗi lần retry đẻ thêm một trang ma.
  it('lỗi ở bước ghi nội dung → 500 nhưng KHÔNG để lại trang ma trong danh sách', async () => {
    const { app, coKeyAlice } = await dungApp({ fetchTrangHong: true })
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Báo cáo', markdown: 'Nội dung' }),
    })
    expect(res.status).toBe(500)
    const { pages } = await (await app.request('/api/agent/pages', { headers: coKeyAlice })).json()
    expect(pages).toEqual([])
  })

  // Nếu bundle chuyển đổi không nạp được thì nhóm route phải vẫn được đăng ký:
  // không đăng ký thì Hono trả 404 text/plain, trùng nghĩa với "trang không tồn tại"
  // trong tài liệu; agent kết luận sai là id hỏng.
  it('thiếu bundle → 503 agent_unavailable (JSON), không phải 404', async () => {
    const { app, coKeyAlice } = await dungApp({ khongCoBundle: true })
    const res = await app.request('/api/agent/pages', { headers: coKeyAlice })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'agent_unavailable', lyDo: 'bundle thiếu hàm: markdownToBlocks (giả lập test)' })
  })

  it('thiếu bundle: auth vẫn chạy trước — thiếu key vẫn là 401', async () => {
    const { app } = await dungApp({ khongCoBundle: true })
    expect((await app.request('/api/agent/pages')).status).toBe(401)
  })

  it('thiếu bundle: /api/health báo agent=false và degraded, kèm agentLyDo', async () => {
    const { app } = await dungApp({ khongCoBundle: true })
    const res = await app.request('/api/health')
    const body = await res.json()
    expect(body.agent).toBe(false)
    expect(body.agentLyDo).toBe('bundle thiếu hàm: markdownToBlocks (giả lập test)')
  })

  it('có bundle: /api/health báo agent=true, agentLyDo=null', async () => {
    const { app } = await dungApp()
    const body = await (await app.request('/api/health')).json()
    expect(body.agent).toBe(true)
    expect(body.agentLyDo).toBeNull()
  })
})

// Gate chống trôi lệch giữa hai bản chép tay của cùng một mô hình — khuôn
// "trần hai tầng" của `cauHinhCot.test.ts`. Không có nó thì thêm trạng thái
// thứ 6 ở `baiBlog.ts` mà quên `agentApi.ts` cho ra đúng thứ khó truy nhất:
// UI đặt được trạng thái mới, GET trả ra bình thường (đường đọc không
// validate), nhưng mọi PATCH của worker phát hành — kênh ghi CHÍNH cho
// `da_dang`/`loi_dang` — trả 400 `invalid_body`, không test nào đỏ.
describe('mirror mô hình bài blog client ⇄ server — trôi lệch phải ĐỎ ở đây', () => {
  it('danh sách trạng thái khớp DANH_SACH_TRANG_THAI_BAI của client', () => {
    // So sau khi SẮP XẾP: thứ tự khai không phải hợp đồng, tập giá trị mới là.
    expect([...DANH_SACH_TRANG_THAI_SERVER].sort())
      .toEqual([...(DANH_SACH_TRANG_THAI_BAI as readonly string[])].sort())
  })

  it.each([
    ['TRAN_SEO_TITLE', TRAN_SEO_TITLE, TRAN_SEO_TITLE_SERVER],
    ['TRAN_SEO_DESCRIPTION/TRAN_SEO_MO_TA', TRAN_SEO_DESCRIPTION, TRAN_SEO_MO_TA_SERVER],
    ['TRAN_SEO_MANG', TRAN_SEO_MANG, TRAN_SEO_MANG_SERVER],
    ['TRAN_SEO_MUC', TRAN_SEO_MUC, TRAN_SEO_MUC_SERVER],
    ['TRAN_DICH_MANG', TRAN_DICH_MANG, TRAN_DICH_MANG_SERVER],
    ['TRAN_DICH_MUC', TRAN_DICH_MUC, TRAN_DICH_MUC_SERVER],
    ['TRAN_GHI_CHU_PHAT_HANH', TRAN_GHI_CHU_PHAT_HANH, TRAN_GHI_CHU_PHAT_HANH_SERVER],
    ['TRAN_TOM_TAT', TRAN_TOM_TAT, TRAN_TOM_TAT_SERVER],
  ])('%s khớp giữa client và server', (_ten: string, client: number, server: number) => {
    expect(server).toBe(client)
  })

  it('regex tên đích khớp giữa client và server (so source + flags, không so identity)', () => {
    expect(DANG_TEN_DICH_SERVER.source).toBe(DANG_TEN_DICH.source)
    expect(DANG_TEN_DICH_SERVER.flags).toBe(DANG_TEN_DICH.flags)
  })

  it('regex henDang khớp giữa client và server', () => {
    expect(DANG_HEN_DANG_SERVER.source).toBe(DANG_HEN_DANG.source)
    expect(DANG_HEN_DANG_SERVER.flags).toBe(DANG_HEN_DANG.flags)
  })

  // Cùng regex vẫn có thể lệch ở bước so lại `toISOString`, nên chạy cả hai hàm qua
  // một bộ mẫu. Lệch ở đây = server nhận giá trị mà `listPages` bỏ (dispatcher thấy
  // trang không hẹn → đăng ngay), hoặc nhận giá trị Go `time.Parse(RFC3339)` từ chối.
  it.each([
    ['2026-11-17T13:00:00Z', true],
    ['2026-11-17T13:00:00.1Z', true],
    ['2026-11-17T13:00:00.123Z', true],
    ['2028-02-29T00:00:00Z', true],
    ['2026-12-31T23:59:59Z', true],
    ['2026-01-01T00:00:00Z', true],
    ['2026-02-29T00:00:00Z', false],
    ['2100-02-29T00:00:00Z', false],
    ['2026-11-17T23:59:60Z', false],
    ['2026-11-17T13:60:00Z', false],
    ['2026-11-17T13:00:00.1234Z', false],
    ['2026-11-17T13:00:00.Z', false],
    ['2026-11-17T13:00:00z', false],
    ['2026-11-17t13:00:00Z', false],
    ['2026-11-17T13:00:00Z\n', false],
    [' 2026-11-17T13:00:00Z', false],
    ['2026-11-17T20:00:00+07:00', false],
    ['', false],
  ])('henDang %j → %s ở cả client lẫn server', (v: string, hopLe: boolean) => {
    expect(laHenDang(v)).toBe(hopLe)
    expect(henDangHopLe(v)).toBe(hopLe)
  })
})

// Gate NGUỒN, cùng khuôn `_phuDu` ở agentApi.ts và các gate "0 phụ thuộc" ở
// storage.test.ts: một số hợp đồng không đo được qua hành vi runtime vì hằng
// hiện tại tình cờ làm hai nhánh trùng nhau. `laTrangWiki` là ca đó — hôm nay
// `NHAN_WIKI === 'wiki'` (đã thường) nên `khoaNhan(NHAN_WIKI)` và `NHAN_WIKI`
// cho cùng kết quả, mọi test qua HTTP đều xanh với CẢ HAI bản. Cái phải khoá là
// ý định: đổi hằng thành 'Wiki' thì guard vẫn khớp thay vì im lặng 403 mọi
// trang. Chỉ soi được ở tầng nguồn.
describe('laTrangWiki phải so khoaNhan HAI PHÍA', () => {
  const NGUON_AGENT_API = readFileSync(new URL('./agentApi.ts', import.meta.url), 'utf-8')

  it('gate đọc được nội dung thật của agentApi.ts, không phải đang mù', () => {
    expect(NGUON_AGENT_API).toContain('const laTrangWiki = ')
  })

  it('vế hằng cũng đi qua khoaNhan, không so literal', () => {
    const than = NGUON_AGENT_API.split('const laTrangWiki = ')[1]?.split('\n/**')[0] ?? ''
    expect(
      than,
      'laTrangWiki so NHAN_WIKI trần — đổi hằng thành "Wiki" sẽ 403 mọi trang',
    ).toContain('khoaNhan(NHAN_WIKI)')
  })

  it('gate trong transact của suaNoiDung đọc workspace từ direct connection đang giữ (wsConn.document), không đọc lại qua docUpdate', () => {
    const than = NGUON_AGENT_API.split('const suaNoiDung = ')[1]?.split("app.post('/api/agent/pages/:id/append'")[0] ?? ''
    expect(than.length).toBeGreaterThan(500)
    expect(than.length).toBeLessThan(12000)
    // Trong callback ghiDoc(ten, …) không được có docUpdate(deps, tenWs — đó là
    // bản đọc ngoài transact, chính cửa sổ TOCTOU đang đóng.
    const trongGhiDoc = than.split('oke = await ghiDoc(ten,')[1]?.split('} finally {')[0] ?? ''
    expect(trongGhiDoc.length).toBeGreaterThan(100)
    expect(trongGhiDoc).toContain('wsConn.document')
    expect(trongGhiDoc).not.toContain('docUpdate(')
  })

  it('laTrangNguon cũng so khoaNhan(NHAN_NGUON) hai phía', () => {
    const than = NGUON_AGENT_API.split('const laTrangNguon = ')[1]?.split('\n/**')[0] ?? ''
    // Chặn xanh rỗng: nếu tách hụt (dòng sau không mở bằng /**) thì `than` nuốt
    // cả phần còn lại của file, vốn cũng chứa chuỗi cần tìm ở helper khác.
    expect(than.length).toBeLessThan(300)
    expect(than).toContain('khoaNhan(NHAN_NGUON)')
  })

  it('gate PATCH nhan (gateSuaNhan) đọc TRONG transact ghiDoc, không hoist ra ngoài bằng metaTruoc', () => {
    // Route PATCH là route CUỐI file — cắt từ marker của nó tới hết file, y hệt
    // khuôn `suaNoiDung` ở ca trên. Một implementation hồi quy về hoist gate ra
    // trước `ghiDoc` (quyết bằng `metaTruoc` chụp sớm) vẫn gọi `gateSuaNhan(`,
    // nhưng gọi đó rơi vào phần TRƯỚC callback thay vì TRONG — ca test HTTP
    // (403 kèm title không đổi) không phân biệt được hai cách viết này vì cả
    // hai đều trả đúng 403 khi không có PATCH đua chen giữa; ca này khoá vị
    // trí trong VĂN BẢN NGUỒN thay vì hành vi runtime.
    const than = NGUON_AGENT_API.split("app.patch('/api/agent/pages/:id'")[1] ?? ''
    expect(than.length).toBeGreaterThan(3000)
    expect(than.length).toBeLessThan(8000)
    const truocGhiDoc = than.split('ghiDoc(tenWs(username), (d) =>')[0] ?? ''
    const trongGhiDoc = than.split('ghiDoc(tenWs(username), (d) =>')[1]?.split('if (khongThay)')[0] ?? ''
    expect(trongGhiDoc.length).toBeGreaterThan(100)
    expect(trongGhiDoc.length).toBeLessThan(3000)
    expect(trongGhiDoc).toContain('gateSuaNhan(')
    expect(truocGhiDoc).not.toContain('gateSuaNhan(')
  })
})

describe('tìm toàn văn dùng ĐÚNG MỘT bản normalizeForSearch (W4)', () => {
  it('bundle re-export cùng đối tượng hàm với src/utils/searchPages.ts', async () => {
    // @ts-expect-error — import chéo server → app; xem khối comment dài ở
    // `contract.test.ts` (nodenext ⇄ bundler, thêm đuôi `.js` là kéo cả cây
    // import của app vào chương trình server).
    const { normalizeForSearch } = await import('../../src/utils/searchPages')
    expect(chuyenDoi.normalizeForSearch).toBe(normalizeForSearch)
  })

  it('server/src/timToanVan.ts không tự chuẩn hoá dấu', () => {
    const nguon = readFileSync(new URL('./timToanVan.ts', import.meta.url), 'utf-8')
    expect(nguon).toContain('normalizeForSearch')
    expect(nguon, 'timToanVan.ts chép tay chuẩn hoá — phải dùng chuyenDoi.normalizeForSearch').not.toMatch(/\.normalize\(|\\u0300|toLowerCase\(\)/)
  })

  it('TRAN_Q server = 200 (khớp docs/agent-api.md)', () => {
    expect(TRAN_Q).toBe(200)
  })
})
