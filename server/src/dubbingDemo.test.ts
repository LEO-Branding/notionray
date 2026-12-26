import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentDeps, BoChuyenDoi } from './agentApi.js'
import type { Db, DemoRow } from './db.js'
import type { GiongLocal } from './giongLocal.js'
import { xoaCacheCay } from './publicTreeCache.js'
import { xoaCacheDemo } from './dubbingDemo.js'
import {
  chuyenDoi, donDungApp, dungApp, manifestDub, taoTrang, trangDub, VID, xoaTrangMem,
} from './agentTasks.fixture.js'

type DemoDb = Pick<Db, 'listDemo' | 'docDemo' | 'listDemoCuaChu' | 'ghimDemo' | 'boGhimDemo'>

/** In-memory `dubbing_demo`: same ordering and (owner, pageId) idempotence as `server/src/db/demo.ts`. */
function ganDemoGia(db: object): DemoRow[] {
  const hang: DemoRow[] = []
  const theoThuTu = (a: DemoRow, b: DemoRow) => a.thuTu - b.thuTu
  const fake: DemoDb = {
    async listDemo(gioiHan) {
      return [...hang].sort(theoThuTu).slice(0, gioiHan)
    },
    async docDemo(id) {
      return hang.find((h) => h.id === id) ?? null
    },
    async listDemoCuaChu(owner) {
      return hang.filter((h) => h.owner === owner).sort(theoThuTu)
    },
    async ghimDemo(r) {
      const cu = hang.find((h) => h.owner === r.owner && h.pageId === r.pageId)
      if (cu !== undefined) {
        cu.videoId = r.videoId
        return { id: cu.id, moi: false }
      }
      hang.push({ ...r, thuTu: Math.max(0, ...hang.map((h) => h.thuTu)) + 1 })
      return { id: r.id, moi: true }
    },
    async boGhimDemo(owner, id) {
      const i = hang.findIndex((h) => h.owner === owner && h.id === id)
      if (i < 0) return false
      hang.splice(i, 1)
      return true
    },
  }
  Object.assign(db, fake)
  return hang
}

/** The raw fence JSON of a `manifestDub(...)` markdown. */
const nguon = (m: string) => m.slice(m.indexOf('```dubtrack\n') + '```dubtrack\n'.length, m.lastIndexOf('\n```'))

// The client parses served strings with its own `docDubtrack`; cross-import like `dubtrackRef.test.ts`.
let docDubtrack: (source: string) => unknown
beforeAll(async () => {
  // @ts-expect-error — server → app import, same trick as dubtrackRef.test.ts
  const mod = await import('../../src/blocknote/blocks/youtube/youtubeModel')
  docDubtrack = (mod as { docDubtrack: (s: string) => unknown }).docDubtrack
})
const manifestCua = (m: string) => docDubtrack(nguon(m))

async function dung(tuyChon: { dubbingMoChoUser?: boolean } = {}) {
  const ctx = await dungApp({}, null, tuyChon)
  const demo = ganDemoGia(ctx.agent.db)
  const taoTrangTen = async (key: Record<string, string>, title: string, markdown: string) => {
    const res = await ctx.app.request('/api/agent/pages', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify({ title, markdown }),
    })
    expect(res.status).toBe(201)
    return (await res.json()).id as string
  }
  const ghim = (key: Record<string, string> | null, body: unknown) => ctx.app.request('/api/dubbing/ghim', {
    method: 'POST', headers: { ...(key ?? {}), 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const ghimId = async (key: Record<string, string>, pageId: string) => {
    const res = await ghim(key, { pageId, videoId: VID })
    expect(res.status).toBe(200)
    return (await res.json()).id as string
  }
  const danhSach = () => ctx.app.request('/api/dubbing/demo')
  const chiTiet = (id: string) => ctx.app.request(`/api/dubbing/demo/${id}`)
  const thayNoiDung = (owner: string, pageId: string, markdown: string) => ctx.store.ghi(
    `${owner}/page:${pageId}`, chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks(markdown), 'replace'),
  )
  return { ...ctx, demo, taoTrangTen, ghim, ghimId, danhSach, chiTiet, thayNoiDung }
}

const M1 = manifestDub(['f1'])
const M2 = manifestDub(['f2'], 'local:giong-a')

describe('dubbing demo — public routes', () => {
  beforeEach(() => {
    // Both caches are keyed by updated_at, and every fixture store restarts its clock at 1.
    xoaCacheCay()
    xoaCacheDemo()
  })
  afterEach(donDungApp)

  it('danh sach cong khai', async () => {
    const { taoTrangTen, ghimId, app, coKeyAlice, coKeyBob } = await dung()
    const id1 = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Video một', trangDub('Xin chào', M1)))
    const id2 = await ghimId(coKeyBob, await taoTrangTen(coKeyBob, 'Video hai', trangDub('Xin chào', M2)))
    // A garbage bearer must not matter: the public handlers never read Authorization.
    const res = await app.request('/api/dubbing/demo', { headers: { Authorization: 'Bearer rac' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(Object.keys(body).sort()).toEqual(['giongLocal', 'items'])
    expect(body.items).toEqual([
      { id: id1, videoId: VID, tieuDe: 'Video một', cacGiong: ['alloy'] },
      { id: id2, videoId: VID, tieuDe: 'Video hai', cacGiong: ['local:giong-a'] },
    ])
    for (const item of body.items) expect(Object.keys(item).sort()).toEqual(['cacGiong', 'id', 'tieuDe', 'videoId'])
    expect(body.giongLocal).toEqual([])
  })

  it('bo trang da xoa', async () => {
    const { taoTrangTen, ghimId, danhSach, chiTiet, hocuspocus, coKeyAlice } = await dung()
    const id1 = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1)))
    const p2 = await taoTrangTen(coKeyAlice, 'Hai', trangDub('Xin chào', M1))
    const id2 = await ghimId(coKeyAlice, p2)
    expect((await (await danhSach()).json()).items).toHaveLength(2)
    expect((await chiTiet(id2)).status).toBe(200)
    await xoaTrangMem(hocuspocus, 'alice', p2)
    expect((await (await danhSach()).json()).items.map((i: { id: string }) => i.id)).toEqual([id1])
    const res = await chiTiet(id2)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'khong_tim_thay' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  // The child itself carries no `deletedAt`: two devices can create it and trash its parent at the same moment.
  it('bo trang con cua trang da xoa', async () => {
    const { app, ghimId, danhSach, chiTiet, hocuspocus, coKeyAlice } = await dung()
    const tao = async (body: Record<string, unknown>) => {
      const res = await app.request('/api/agent/pages', {
        method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify(body),
      })
      expect(res.status).toBe(201)
      return (await res.json()).id as string
    }
    const cha = await tao({ title: 'Cha', markdown: 'x' })
    const con = await tao({ title: 'Con', markdown: trangDub('Xin chào', M1), parentId: cha })
    const id = await ghimId(coKeyAlice, con)
    expect((await chiTiet(id)).status).toBe(200)
    await xoaTrangMem(hocuspocus, 'alice', cha)
    expect((await (await danhSach()).json()).items).toEqual([])
    expect((await chiTiet(id)).status).toBe(404)
  })

  it('bo trang khong con long tieng', async () => {
    const { taoTrangTen, ghimId, danhSach, chiTiet, thayNoiDung, coKeyAlice } = await dung()
    const p1 = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    const id1 = await ghimId(coKeyAlice, p1)
    const p2 = await taoTrangTen(coKeyAlice, 'Hai', trangDub('Xin chào', M1))
    const id2 = await ghimId(coKeyAlice, p2)
    thayNoiDung('alice', p1, trangDub())
    // The youtube block itself is gone: no player to attach a dub to.
    thayNoiDung('alice', p2, 'Chỉ còn chữ\n\n' + M1)
    expect((await (await danhSach()).json()).items).toEqual([])
    for (const id of [id1, id2]) {
      const res = await chiTiet(id)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'khong_tim_thay' })
    }
  })

  it('chi tiet', async () => {
    const { taoTrangTen, ghimId, chiTiet, danhSach, agent, coKeyAlice } = await dung()
    const giong: GiongLocal[] = [{ id: 'local:mai', ten: 'Mai', moTa: 'Giọng nữ miền Bắc' }]
    Object.assign(agent.db, { docGiongLocal: async () => giong })
    const mLocal = manifestDub(['f3'], 'local:mai')
    const id = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Học tiếng Anh', trangDub('Xin chào', M1 + '\n' + mLocal)))
    const res = await chiTiet(id)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({
      videoId: VID,
      tieuDe: 'Học tiếng Anh',
      doan: [
        { batDauMs: 0, ketThucMs: 4200, viet: 'Xin chào', goc: 'Hello' },
        { batDauMs: 4200, ketThucMs: 6000, viet: 'Tạm biệt', goc: 'Bye' },
      ],
      dubtracks: expect.any(Array),
      giongLocal: [{ id: 'local:mai', ten: 'Mai' }],
    })
    const served = (await (await chiTiet(id)).json()).dubtracks as string[]
    expect(served.map((x) => docDubtrack(x))).toEqual([manifestCua(M1), manifestCua(mLocal)])
    const ds = await (await danhSach()).json()
    expect(ds.items[0].cacGiong).toEqual(['alloy', 'local:mai'])
    expect(ds.giongLocal).toEqual([{ id: 'local:mai', ten: 'Mai' }])
  })

  it('danh sach ten giong cong khai: chi id + ten, khong can key, khong lo moTa', async () => {
    const { app, agent } = await dung()
    const giong: GiongLocal[] = [{ id: 'local:mai', ten: 'Mai', moTa: 'Giọng nữ miền Bắc' }]
    Object.assign(agent.db, { docGiongLocal: async () => giong })
    const res = await app.request('/api/dubbing/giong', { headers: { Authorization: 'Bearer rac' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ giong: [{ id: 'local:mai', ten: 'Mai' }] })
  })

  it('danh sach ten giong rong khi chua co giong local', async () => {
    const { app } = await dung()
    const res = await app.request('/api/dubbing/giong')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ giong: [] })
  })

  it('hai ban cung giong → mot muc, ban sau thang', async () => {
    const { taoTrangTen, ghimId, chiTiet, danhSach, coKeyAlice } = await dung()
    const cu = manifestDub(['f1'])
    const khac = manifestDub(['f2'], 'nova')
    const moi = manifestDub(['f3'])
    const id = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Trùng giọng', trangDub('Xin chào', cu + '\n' + khac + '\n' + moi)))
    // Same rule as the own-video path: the later block of a voice wins and moves to the end.
    expect((await (await danhSach()).json()).items[0].cacGiong).toEqual(['nova', 'alloy'])
    const served = (await (await chiTiet(id)).json()).dubtracks as string[]
    expect(served.map((x) => docDubtrack(x))).toEqual([manifestCua(khac), manifestCua(moi)])
  })

  it('chi tiet khong lo khoa la trong fence', async () => {
    const { taoTrangTen, ghimId, chiTiet, coKeyAlice } = await dung()
    const m = JSON.parse(nguon(M1))
    m.bimat = 'BÍ MẬT'
    m.files[0].bimatFile = 'BÍ MẬT'
    m.segments[0].bimatSeg = 'BÍ MẬT'
    const fence = `## Lồng tiếng\n\n\`\`\`dubtrack\n${JSON.stringify(m)}\n\`\`\`\n`
    const id = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Rò', trangDub('Xin chào', fence)))
    const res = await chiTiet(id)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(JSON.stringify(body)).not.toContain('BÍ MẬT')
    expect(JSON.stringify(body)).not.toContain('bimat')
    expect((body.dubtracks as string[]).map((x) => docDubtrack(x))).toEqual([manifestCua(M1)])
  })

  it('mot hang loi khong lam hong ca danh sach', async () => {
    const { taoTrangTen, ghimId, danhSach, agent, coKeyAlice } = await dung()
    const p1 = await taoTrangTen(coKeyAlice, 'Hỏng', trangDub('Xin chào', M1))
    const id1 = await ghimId(coKeyAlice, p1)
    const id2 = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Tốt', trangDub('Xin chào', M2)))
    const cu = agent.db.fetchDocument
    Object.assign(agent.db, {
      fetchDocument: async (ten: string) => {
        if (ten.endsWith(`page:${p1}`)) throw new Error('hỏng một hàng')
        return cu.call(agent.db, ten)
      },
    })
    xoaCacheDemo()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const res = await danhSach()
    expect(res.status).toBe(200)
    expect((await res.json()).items.map((i: { id: string }) => i.id)).toEqual([id2])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(id1), expect.anything())
    warn.mockRestore()
  })

  it('chi tiet id la → 404', async () => {
    const { chiTiet } = await dung()
    for (const id of ['khong-co', 'a'.repeat(65), 'm%E1%BA%ABu']) {
      const res = await chiTiet(id)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'khong_tim_thay' })
    }
  })

  it('khong lo noi dung khac', async () => {
    const { taoTrangTen, ghimId, chiTiet, danhSach, coKeyAlice } = await dung()
    const them = 'BÍ MẬT S25\n\n| Khoá | Giá |\n| --- | --- |\n| BẢNG KÍN S25 | 1 |\n\n' + M1
    const pageId = await taoTrangTen(coKeyAlice, 'Video công khai', trangDub('Xin chào', them))
    const id = await ghimId(coKeyAlice, pageId)
    const chiTietRes = await chiTiet(id)
    expect(chiTietRes.status).toBe(200)
    const ds = await danhSach()
    for (const body of [await chiTietRes.json(), await ds.json()]) {
      const json = JSON.stringify(body)
      expect(json).not.toContain('BÍ MẬT')
      expect(json).not.toContain('BẢNG KÍN')
      expect(json).not.toContain(pageId)
      expect(json).not.toContain('alice')
    }
  })

  it('bundle chua nap', async () => {
    const { taoTrangTen, ghimId, ghim, danhSach, chiTiet, agent, coKeyAlice } = await dung()
    const pageId = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    const id = await ghimId(coKeyAlice, pageId)
    const a = agent as AgentDeps
    a.layChuyenDoi = () => null
    a.layLyDoBundle = () => 'bundle lệch phiên bản'
    for (const res of [await danhSach(), await chiTiet(id), await ghim(coKeyAlice, { pageId, videoId: VID })]) {
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'agent_unavailable', lyDo: 'bundle lệch phiên bản' })
    }
  })

  it('cache theo updated_at', async () => {
    const { taoTrangTen, ghimId, chiTiet, thayNoiDung, agent, coKeyAlice } = await dung()
    const a = agent as AgentDeps
    const goc = a.layChuyenDoi
    let dem = 0
    a.layChuyenDoi = () => {
      const bo = goc() as BoChuyenDoi
      return { ...bo, docDuLieuLongTieng: (u, v) => { dem++; return bo.docDuLieuLongTieng(u, v) } }
    }
    const pageId = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    const id = await ghimId(coKeyAlice, pageId)
    expect((await chiTiet(id)).status).toBe(200)
    expect((await chiTiet(id)).status).toBe(200)
    expect(dem).toBe(1)
    thayNoiDung('alice', pageId, trangDub('Xin chào', M2))
    const res = await chiTiet(id)
    expect(dem).toBe(2)
    // M2 is a re-dub of the same video: the pin follows the page, not the old manifest.
    expect(((await res.json()).dubtracks as string[]).map((x) => docDubtrack(x))).toEqual([manifestCua(M2)])
  })

  it('manifest khong parse duoc → demo khong song, chi tiet 404', async () => {
    const { taoTrangTen, ghimId, chiTiet, agent, coKeyAlice } = await dung()
    const a = agent as AgentDeps
    const goc = a.layChuyenDoi
    const id = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Hỏng', trangDub('Xin chào', M1)))
    // Swapped after pinning: the pin itself validates through the same bundle.
    a.layChuyenDoi = () => {
      const bo = goc() as BoChuyenDoi
      return {
        ...bo,
        docDuLieuLongTieng: (u, v) => {
          const du = bo.docDuLieuLongTieng(u, v)
          return du === null ? null : { ...du, dubtracks: du.dubtracks.map((d) => ({ ...d, source: '{' })) }
        },
      }
    }
    xoaCacheDemo()
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await chiTiet(id)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'khong_tim_thay' })
    err.mockRestore()
  })

  it('ghim videoId khac khong lam hong cache cua demo', async () => {
    const { taoTrangTen, ghim, danhSach, coKeyAlice } = await dung()
    const pageId = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    // Same page, same updated_at, another video: must not leave a "no dub" entry the real videoId then reads.
    const sai = await ghim(coKeyAlice, { pageId, videoId: 'AAAAAAAAAAA' })
    expect(sai.status).toBe(404)
    expect(await sai.json()).toEqual({ error: 'khong_co_long_tieng' })
    expect((await ghim(coKeyAlice, { pageId, videoId: VID })).status).toBe(200)
    expect((await (await danhSach()).json()).items).toHaveLength(1)
  })

  it('chu bi ha quyen', async () => {
    const { taoTrangTen, ghimId, danhSach, chiTiet, roles, coKeyAlice } = await dung()
    const id1 = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1)))
    const id2 = await ghimId(coKeyAlice, await taoTrangTen(coKeyAlice, 'Hai', trangDub('Xin chào', M1)))
    expect((await chiTiet(id1)).status).toBe(200)
    roles.alice = 'user'
    expect((await (await danhSach()).json()).items).toEqual([])
    for (const id of [id1, id2]) {
      const res = await chiTiet(id)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'khong_tim_thay' })
    }
    // Same page snapshot as before the demotion: a stale cache entry would not matter, the role is read per request.
    roles.alice = 'admin'
    expect((await (await danhSach()).json()).items.map((i: { id: string }) => i.id)).toEqual([id1, id2])
    expect((await chiTiet(id2)).status).toBe(200)
  })

  it('rate limit', async () => {
    const { app } = await dung()
    const xff = { headers: { 'X-Forwarded-For': '203.0.113.50' } }
    // Half list, half detail: both public paths burn the same bucket, each request once
    // (a second matcher on the bare list path would count list requests twice).
    for (let i = 0; i < 300; i += 1) {
      const res = await app.request(i % 2 === 0 ? '/api/dubbing/demo' : '/api/dubbing/demo/khong-co', xff)
      expect(res.status).not.toBe(429)
    }
    for (const path of ['/api/dubbing/demo', '/api/dubbing/demo/khong-co']) {
      const res = await app.request(path, xff)
      expect(res.status, path).toBe(429)
      expect(res.headers.get('Retry-After')).not.toBeNull()
    }
  })
})

describe('dubbing demo — admin pin routes', () => {
  beforeEach(() => {
    xoaCacheCay()
    xoaCacheDemo()
  })
  afterEach(donDungApp)

  it('ghim', async () => {
    const { taoTrangTen, ghim, demo, app, coKeyAlice, coKeyBob, coKeyCarol } = await dung()
    const pageId = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    const res = await ghim(coKeyAlice, { pageId, videoId: VID })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Object.keys(body)).toEqual(['id'])
    expect(body.id).toMatch(/^[A-Za-z0-9_-]{12}$/)
    expect(await (await ghim(coKeyAlice, { pageId, videoId: VID })).json()).toEqual({ id: body.id })
    expect(demo).toHaveLength(1)
    expect(demo[0]).toMatchObject({ owner: 'alice', pageId, videoId: VID })

    const user = await ghim(coKeyCarol, { pageId, videoId: VID })
    expect(user.status).toBe(403)
    expect((await ghim(null, { pageId, videoId: VID })).status).toBe(401)

    const trangBob = await taoTrangTen(coKeyBob, 'Của Bob', trangDub('Xin chào', M1))
    const khac = await ghim(coKeyAlice, { pageId: trangBob, videoId: VID })
    expect(khac.status).toBe(404)
    expect(await khac.json()).toEqual({ error: 'khong_tim_thay' })

    const khongDub = await ghim(coKeyAlice, { pageId: await taoTrang(app, coKeyAlice, trangDub()), videoId: VID })
    expect(khongDub.status).toBe(404)
    expect(await khongDub.json()).toEqual({ error: 'khong_co_long_tieng' })

    for (const sai of [{}, { pageId }, { pageId, videoId: 'ngan' }, { pageId: '../x', videoId: VID }, { pageId: 1, videoId: VID }]) {
      const r = await ghim(coKeyAlice, sai)
      expect(r.status, JSON.stringify(sai)).toBe(400)
      expect(await r.json()).toEqual({ error: 'invalid_body' })
    }
    const khongJson = await app.request('/api/dubbing/ghim', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: '{',
    })
    expect(khongJson.status).toBe(400)
    expect(demo).toHaveLength(1)
  })

  it('ghim chi admin ca khi mo dubbing cho user', async () => {
    const { ghim, app, demo, coKeyCarol, taoTrangTen, roles } = await dung({ dubbingMoChoUser: true })
    roles.carol = 'admin'
    const pageId = await taoTrangTen(coKeyCarol, 'Của Carol', trangDub('Xin chào', M1))
    roles.carol = 'user'
    expect((await ghim(coKeyCarol, { pageId, videoId: VID })).status).toBe(403)
    expect((await app.request('/api/dubbing/ghim', { headers: coKeyCarol })).status).toBe(403)
    expect((await app.request('/api/dubbing/ghim/x', { method: 'DELETE', headers: coKeyCarol })).status).toBe(403)
    expect(demo).toHaveLength(0)
  })

  it('ghim lai sau bo ghim', async () => {
    const { taoTrangTen, ghimId, chiTiet, demo, app, coKeyAlice, coKeyBob } = await dung()
    const pageId = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    const id1 = await ghimId(coKeyAlice, pageId)
    const xoa = (key: Record<string, string>, id: string) => app.request(`/api/dubbing/ghim/${id}`, { method: 'DELETE', headers: key })
    const res = await xoa(coKeyAlice, id1)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect((await chiTiet(id1)).status).toBe(404)
    const id2 = await ghimId(coKeyAlice, pageId)
    expect(id2).not.toBe(id1)
    expect((await chiTiet(id2)).status).toBe(200)

    const lai = await xoa(coKeyAlice, id1)
    expect(lai.status).toBe(404)
    expect(await lai.json()).toEqual({ error: 'khong_tim_thay' })
    // Another admin cannot unpin someone else's demo.
    expect((await xoa(coKeyBob, id2)).status).toBe(404)
    expect(demo.map((d) => d.id)).toEqual([id2])
    expect((await xoa({}, id2)).status).toBe(401)
  })

  it('ghim cua toi', async () => {
    const { taoTrangTen, ghimId, app, coKeyAlice, coKeyBob } = await dung()
    const p1 = await taoTrangTen(coKeyAlice, 'Một', trangDub('Xin chào', M1))
    const id1 = await ghimId(coKeyAlice, p1)
    await ghimId(coKeyBob, await taoTrangTen(coKeyBob, 'Hai', trangDub('Xin chào', M1)))
    const res = await app.request('/api/dubbing/ghim', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ items: [{ id: id1, pageId: p1 }] })
    expect((await app.request('/api/dubbing/ghim')).status).toBe(401)
  })
})
