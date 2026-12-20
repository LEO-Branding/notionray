import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { docKhongDoi, tenBanTruoc } from './agentTasks.js'
import {
  chuyenDoi,
  dungApp,
  donDungApp,
  type HongTuyChon,
} from './agentTasks.fixture.js'

describe('xong viet_bai', () => {
  afterEach(donDungApp)

  type App = Awaited<ReturnType<typeof dungApp>>['app']
  type Key = Record<string, string>
  type Seo = { title?: string; description?: string; tuKhoa?: string[]; tags?: string[] }
  type Meta = { id: string; title: string; parentId?: string; nhan?: string[]; trangThaiBai?: string; seo?: Seo }
  type Trang = { markdown: string; matMat: string[]; meta: Meta }

  const MO_TA = 'Bảy sai lầm thường gặp khi thiết kế website bán hàng và cách LEO Branding xử lý từng lỗi để giữ khách ở lại lâu hơn.'
  const SEO_TITLE = 'seo_title: Thiết kế website bán hàng: 7 sai lầm cần tránh'
  const FRONT = [
    '---',
    'tieu_de: Thiết kế website bán hàng: 7 sai lầm khiến khách rời đi',
    SEO_TITLE,
    `seo_description: ${MO_TA}`,
    'tu_khoa: ["thiết kế website bán hàng", "website bán hàng"]',
    'tags: ["thiết kế website", "thương hiệu"]',
    '---',
  ].join('\n')
  const BAI = '## Phần 1\n\nNội dung bài viết'
  const SEO_DAY_DU: Seo = {
    title: 'Thiết kế website bán hàng: 7 sai lầm cần tránh', description: MO_TA,
    tuKhoa: ['thiết kế website bán hàng', 'website bán hàng'], tags: ['thiết kế website', 'thương hiệu'],
  }
  const BAN_TRUOC = /^Bản trước — Bài A — \d{2}\/\d{2} \d{2}:\d{2}$/

  const taoTrangTen = async (app: App, key: Key, title: string, markdown?: string) => {
    const res = await app.request('/api/agent/pages', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' },
      body: JSON.stringify({ title, ...(markdown !== undefined ? { markdown } : {}) }),
    })
    return (await res.json()).id as string
  }
  const taoVaNhan = async (app: App, key: Key, pageId: string, than: object = { loai: 'viet_bai', prompt: 'x' }) => {
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' },
      body: JSON.stringify({ ...than, pageId }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: key })
    return id as string
  }
  const xongVoi = (app: App, key: Key, id: string, markdown: string) =>
    app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify({ markdown }),
    })
  const docTrang = async (app: App, key: Key, id: string) =>
    (await (await app.request(`/api/agent/pages/${id}`, { headers: key })).json()) as Trang
  const con = async (app: App, key: Key, pageId: string) => {
    const { pages } = (await (await app.request('/api/agent/pages', { headers: key })).json()) as { pages: Meta[] }
    return pages.filter((p) => p.parentId === pageId)
  }
  const trangThai = async (app: App, key: Key, id: string) =>
    ((await (await app.request(`/api/agent/tasks/${id}`, { headers: key })).json()) as { task: { trangThai: string } }).task.trangThai

  it('replaces the page and keeps the old content in a child page', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', '# Ý tưởng\n\nDàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ canhBao: [] })
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Phần 1')
    expect(trang.markdown).not.toContain('Dàn ý')
    expect(trang.markdown).not.toContain('tieu_de')
    expect(trang.meta.title).toBe('Thiết kế website bán hàng: 7 sai lầm khiến khách rời đi')
    expect(trang.meta.seo).toEqual(SEO_DAY_DU)
    const cac = await con(app, coKeyAlice, pageId)
    expect(cac).toHaveLength(1)
    expect(cac[0].title).toMatch(BAN_TRUOC)
    expect(cac[0].nhan).toBeUndefined()
    expect(cac[0].trangThaiBai).toBeUndefined()
    expect((await docTrang(app, coKeyAlice, cac[0].id)).markdown).toContain('Dàn ý')
    expect(await trangThai(app, coKeyAlice, id)).toBe('xong')
  })

  it('fills only empty seo fields', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const patch = await app.request(`/api/agent/pages/${pageId}`, {
      method: 'PATCH', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Tên người dùng', seo: { title: 'Của người dùng', tags: [] } }),
    })
    expect(patch.status).toBe(200)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    expect((await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)).status).toBe(200)
    const { meta } = await docTrang(app, coKeyAlice, pageId)
    expect(meta.seo).toEqual({ ...SEO_DAY_DU, title: 'Của người dùng' })
    // The title is not an SEO field: `tieu_de` always wins, the old one survives in the child page name.
    expect(meta.title).toBe('Thiết kế website bán hàng: 7 sai lầm khiến khách rời đi')
  })

  it('second run keeps the first article in a new child page and the first seo', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    expect((await xongVoi(app, coKeyAlice, await taoVaNhan(app, coKeyAlice, pageId), `${FRONT}\n${BAI}`)).status).toBe(200)
    const lan2 = FRONT.replace(SEO_TITLE, 'seo_title: Khác')
    expect((await xongVoi(app, coKeyAlice, await taoVaNhan(app, coKeyAlice, pageId), `${lan2}\n## Bản hai\n\nMới`)).status).toBe(200)
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Bản hai')
    expect(trang.meta.seo?.title).toBe(SEO_DAY_DU.title)
    const cac = await con(app, coKeyAlice, pageId)
    expect(cac).toHaveLength(2)
    const noiDung = await Promise.all(cac.map(async (p) => (await docTrang(app, coKeyAlice, p.id)).markdown))
    expect(noiDung.some((m) => m.includes('Dàn ý'))).toBe(true)
    expect(noiDung.some((m) => m.includes('Phần 1'))).toBe(true)
  })

  it('empty page: no child page', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    expect((await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)).status).toBe(200)
    expect(await con(app, coKeyAlice, pageId)).toHaveLength(0)
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Phần 1')
    expect(trang.meta.seo).toEqual(SEO_DAY_DU)
  })

  it('no front matter: article replaces, title and seo untouched', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const res = await xongVoi(app, coKeyAlice, id, `# Tiêu đề\n\n${BAI}`)
    expect(await res.json()).toEqual({ canhBao: [] })
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Phần 1')
    expect(trang.markdown).not.toContain('Dàn ý')
    expect(trang.meta.title).toBe('Bài A')
    expect(trang.meta.seo).toBeUndefined()
    expect(await con(app, coKeyAlice, pageId)).toHaveLength(1)
  })

  it('invalid front matter key is reported, the rest applies', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const sai = FRONT.replace(SEO_TITLE, `seo_title: ${'a'.repeat(71)}`)
    const res = await xongVoi(app, coKeyAlice, id, `${sai}\n${BAI}`)
    expect(await res.json()).toEqual({ canhBao: ['front_matter_seo_title_invalid'] })
    const seo = (await docTrang(app, coKeyAlice, pageId)).meta.seo
    expect(seo?.title).toBeUndefined()
    expect(seo?.description).toBe(MO_TA)
  })

  it('front matter with no article: 400, task stays dang_chay', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    expect((await xongVoi(app, coKeyAlice, id, `${FRONT}\n\n`)).status).toBe(400)
    expect(await trangThai(app, coKeyAlice, id)).toBe('dang_chay')
  })

  it('matMat on the page: appends, no child, no meta', async () => {
    const { app, coKeyAlice } = await dungApp()
    const bang = '| Khoản | Tiền |\n| --- | --- |\n| A | 100 |\n| Tổng | =SUM(B1:B2) |\n'
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', bang)
    expect((await docTrang(app, coKeyAlice, pageId)).matMat).not.toEqual([])
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(await res.json()).toEqual({ canhBao: ['matMat_append'] })
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Tổng')
    expect(trang.markdown).toContain('Phần 1')
    expect(trang.meta.title).toBe('Bài A')
    expect(trang.meta.seo).toBeUndefined()
    expect(await con(app, coKeyAlice, pageId)).toHaveLength(0)
  })

  it('child page creation fails: 503 store_failed, page untouched, task loi', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    hong.taoTrangNem = true
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })
    hong.taoTrangNem = false
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Dàn ý')
    expect(trang.markdown).not.toContain('Phần 1')
    expect(trang.meta.title).toBe('Bài A')
    expect(await trangThai(app, coKeyAlice, id)).toBe('loi')
  })

  it('replace fails after the child page exists: 503, page untouched, child kept, a retry gets 409', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    // First call writes the child page, the second one is the replace on the page itself.
    let lan = 0
    hong.trongSuaNoiDung = () => {
      if (++lan === 2) throw new Error('fragment gốc không phải blockGroup')
    }
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })
    hong.trongSuaNoiDung = undefined
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Dàn ý')
    expect(trang.markdown).not.toContain('Phần 1')
    expect(trang.meta.title).toBe('Bài A')
    expect(await trangThai(app, coKeyAlice, id)).toBe('loi')
    const cac = await con(app, coKeyAlice, pageId)
    expect(cac).toHaveLength(1)
    expect((await docTrang(app, coKeyAlice, cac[0].id)).markdown).toContain('Dàn ý')
    expect((await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)).status).toBe(409)
    expect(await con(app, coKeyAlice, pageId)).toHaveLength(1)
  })

  it('page deleted while the child page is written: 404, task loi trang_da_xoa', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice, store, hocuspocus } = await dungApp(hong)
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    hong.trongSuaNoiDung = () => {
      hong.trongSuaNoiDung = undefined
      const ten = 'alice/workspace'
      const xoa = (d: Y.Doc) => (d.getMap('pages').get(pageId) as Y.Map<unknown>).set('deletedAt', new Date().toISOString())
      const trongRam = hocuspocus.documents.get(ten)
      if (trongRam !== undefined) {
        xoa(trongRam)
        return
      }
      const d = new Y.Doc()
      Y.applyUpdate(d, store.docs.get(ten)!)
      xoa(d)
      store.ghi(ten, Y.encodeStateAsUpdate(d))
    }
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
    const { task } = (await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()) as {
      task: { trangThai: string; loi: string | null }
    }
    expect(task).toMatchObject({ trangThai: 'loi', loi: 'trang_da_xoa' })
  })

  it('tenBanTruoc stays within TRAN_TITLE UTF-16 units without splitting an emoji', () => {
    const luc = new Date('2026-10-10T17:30:00Z')
    expect(tenBanTruoc('', luc)).toBe('Bản trước — 11/10 00:30')
    const ten = tenBanTruoc('😀'.repeat(200), luc)
    expect(ten.length).toBeLessThanOrEqual(200)
    expect(ten).toMatch(/^Bản trước — (😀)+ — 11\/10 00:30$/)
  })

  it('a page edited between the snapshot and the write is appended to, never replaced', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice, store, hocuspocus } = await dungApp(hong)
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const ten = `alice/page:${pageId}`
    hong.trongTaoTrang = () => {
      hong.trongTaoTrang = undefined
      const blocks = chuyenDoi.markdownToBlocks('Sửa giữa chừng')
      const trongRam = hocuspocus.documents.get(ten)
      if (trongRam !== undefined) {
        Y.applyUpdate(trongRam, chuyenDoi.suaNoiDungUpdate(Y.encodeStateAsUpdate(trongRam), blocks, 'append'))
        return
      }
      const cu = store.docs.get(ten)!
      store.ghi(ten, Y.mergeUpdates([cu, chuyenDoi.suaNoiDungUpdate(cu, blocks, 'append')]))
    }
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(await res.json()).toEqual({ canhBao: ['doi_trong_luc_ghi'] })
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Dàn ý')
    expect(trang.markdown).toContain('Sửa giữa chừng')
    expect(trang.markdown).toContain('Phần 1')
    expect(trang.meta.title).toBe('Bài A')
    expect(trang.meta.seo).toBeUndefined()
    expect(await trangThai(app, coKeyAlice, id)).toBe('xong')
  })

  it('docKhongDoi compares the document state with the snapshot', () => {
    const goc = new Y.Doc()
    Y.applyUpdate(goc, chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks('A'), 'replace'))
    const truoc = Y.encodeStateAsUpdate(goc)
    expect(docKhongDoi(truoc, truoc)).toBe(true)
    expect(docKhongDoi(Y.encodeStateAsUpdate(new Y.Doc()), null)).toBe(true)
    expect(docKhongDoi(truoc, null)).toBe(false)
    Y.applyUpdate(goc, chuyenDoi.suaNoiDungUpdate(truoc, chuyenDoi.markdownToBlocks('B'), 'append'))
    expect(docKhongDoi(Y.encodeStateAsUpdate(goc), truoc)).toBe(false)
  })

  it('meta write fails: 200 meta_failed, task xong, content replaced', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    hong.suaMetaNem = true
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ canhBao: ['meta_failed'] })
    hong.suaMetaNem = false
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Phần 1')
    expect(trang.meta.title).toBe('Bài A')
    expect(await con(app, coKeyAlice, pageId)).toHaveLength(1)
    expect(await trangThai(app, coKeyAlice, id)).toBe('xong')
  })

  it('other kinds still append front-matter-looking text verbatim', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrangTen(app, coKeyAlice, 'Bài A', 'Dàn ý')
    const id = await taoVaNhan(app, coKeyAlice, pageId, {
      loai: 'phu_de', duLieu: { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' },
    })
    const res = await xongVoi(app, coKeyAlice, id, `${FRONT}\n${BAI}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({})
    const trang = await docTrang(app, coKeyAlice, pageId)
    expect(trang.markdown).toContain('Dàn ý')
    expect(trang.markdown).toContain('tieu_de')
    expect(trang.meta.title).toBe('Bài A')
    expect(await con(app, coKeyAlice, pageId)).toHaveLength(0)
  })
})
