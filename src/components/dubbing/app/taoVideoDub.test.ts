import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { taoVideoDub, HAN_GHI_MAY_CHU_MS, type DepsTaoVideo } from './taoVideoDub'
import { LoiAi } from '../../../ai/goiAiStream'
import { cauChamTranTrang } from '../../../appShell/useCheDoDub'
import { listPages } from '../../../collab/workspace'
import type { CollabDoc } from '../../../collab/docManager'

const setPendingTemplate = vi.fn()
vi.mock('../../../blocknote/templatePending', async (orig) => ({
  ...(await orig<object>()),
  setPendingTemplate: (...a: unknown[]) => setPendingTemplate(...a),
}))

const Y_URL = 'https://youtu.be/dQw4w9WgXcQ'
const VID = 'dQw4w9WgXcQ'

function tay(name: string) {
  const h: CollabDoc = { name, doc: new Y.Doc(), provider: null, whenLoaded: Promise.resolve(), release: vi.fn() }
  return h
}

function dung(over: Partial<DepsTaoVideo> = {}) {
  const workspace = tay('workspace')
  const trang = tay('page:p1')
  const thuTu: string[] = []
  const deps: DepsTaoVideo = {
    workspace,
    pages: [],
    nguoiDung: null,
    moDoc: () => trang,
    choGhiLenMayChu: vi.fn(async () => {
      thuTu.push('ack')
      return true
    }),
    ghiThan: vi.fn(async (frag) => {
      frag.insert(0, [new Y.XmlElement('blockGroup')])
    }),
    guiPhuDe: vi.fn(async () => {
      thuTu.push('post')
      return { id: 't1', longTiengSau: true }
    }),
    taoId: () => 'p1',
    bayGio: () => '2026-10-30T00:00:00.000Z',
    ...over,
  }
  return { deps, workspace, trang, thuTu }
}
const Y_IN = { url: Y_URL, videoId: VID, giong: 'g1' }

describe('taoVideoDub', () => {
  it('writes the page meta synchronously', () => {
    const { deps, workspace } = dung({ pages: [{ id: 'a', title: 'a', order: 0, createdAt: 'x' }] })
    const r = taoVideoDub(deps, Y_IN)
    expect(r).toMatchObject({ ok: true, pageId: 'p1' })
    expect(listPages(workspace.doc).find((p) => p.id === 'p1')).toMatchObject({
      title: 'Learn — video YouTube', icon: '🎧', layout: 'doc', nhan: ['learn'], videoId: VID, order: 1,
    })
  })

  it('writes one youtube block into an empty body', async () => {
    const { deps } = dung()
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    await r.xong
    expect(deps.ghiThan).toHaveBeenCalledTimes(1)
    expect(vi.mocked(deps.ghiThan).mock.calls[0]![1]).toEqual([
      { type: 'youtube', props: { source: JSON.stringify({ url: Y_URL, videoId: VID }) } },
    ])
  })

  it('does not write over a body that already has content', async () => {
    const { deps, trang } = dung()
    trang.doc.getXmlFragment('document-store').insert(0, [new Y.XmlElement('blockGroup')])
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    await r.xong
    expect(deps.ghiThan).not.toHaveBeenCalled()
  })

  it('posts only after the server acked workspace and page', async () => {
    const { deps, workspace, trang, thuTu } = dung()
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    expect(await r.xong).toEqual({ ket: 'dang_chay', taskId: 't1' })
    expect(deps.choGhiLenMayChu).toHaveBeenCalledWith([workspace, trang], expect.any(Number))
    expect(vi.mocked(deps.choGhiLenMayChu).mock.calls[0]![1]).toBeLessThanOrEqual(HAN_GHI_MAY_CHU_MS)
    expect(HAN_GHI_MAY_CHU_MS).toBe(10_000)
    expect(thuTu).toEqual(['ack', 'post'])
    expect(deps.guiPhuDe).toHaveBeenCalledWith('p1', Y_URL, VID, 'g1')
    expect(trang.release).toHaveBeenCalledTimes(1)
  })

  it('no ack -> no POST, chua_dong_bo, handle released', async () => {
    const { deps, trang } = dung({ choGhiLenMayChu: vi.fn(async () => false) })
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    expect(await r.xong).toEqual({ ket: 'chua_dong_bo' })
    expect(deps.guiPhuDe).not.toHaveBeenCalled()
    expect(trang.release).toHaveBeenCalledTimes(1)
  })

  it('old server (no echo) -> may_chu_cu', async () => {
    const { deps } = dung({ guiPhuDe: vi.fn(async () => ({ id: 't1', longTiengSau: false })) })
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    expect(await r.xong).toEqual({ ket: 'may_chu_cu', taskId: 't1' })
  })

  it('maps a daily-cap error and releases the handle', async () => {
    const { deps, trang } = dung({
      guiPhuDe: vi.fn(async () => {
        throw new LoiAi('x', 'het_luot_ngay')
      }),
    })
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    expect(await r.xong).toEqual({
      ket: 'loi', ma: 'het_luot_ngay', thongBao: 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.',
    })
    expect(trang.release).toHaveBeenCalledTimes(1)
  })

  it('a failing body write is an error outcome, no POST, handle released', async () => {
    const { deps, trang } = dung({
      ghiThan: vi.fn(async () => {
        throw new Error('boom')
      }),
    })
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await r.xong).toEqual({ ket: 'loi', ma: null, thongBao: 'Không tạo được video, thử lại sau.' })
    expect(deps.guiPhuDe).not.toHaveBeenCalled()
    expect(trang.release).toHaveBeenCalledTimes(1)
  })

  it('a page that never loads times out: chua_dong_bo, no write, no POST, released', async () => {
    vi.useFakeTimers()
    try {
      const { deps, trang } = dung()
      trang.whenLoaded = new Promise<void>(() => {})
      const r = taoVideoDub(deps, Y_IN)
      if (!r.ok) throw new Error('refused')
      await vi.advanceTimersByTimeAsync(HAN_GHI_MAY_CHU_MS)
      expect(await r.xong).toEqual({ ket: 'chua_dong_bo' })
      expect(deps.ghiThan).not.toHaveBeenCalled()
      expect(deps.guiPhuDe).not.toHaveBeenCalled()
      expect(trang.release).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses a non-admin at the page cap before touching any doc', () => {
    const moDoc = vi.fn()
    const { deps, workspace } = dung({
      moDoc,
      nguoiDung: {
        id: 'u', email: 'e', role: 'user',
        tran: { tepMb: 1, trang: 500, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 500, linkCongKhai: 0 },
      },
    })
    expect(taoVideoDub(deps, Y_IN)).toEqual({ ok: false, thongBao: cauChamTranTrang(500) })
    expect(moDoc).not.toHaveBeenCalled()
    expect(listPages(workspace.doc)).toEqual([])
  })

  it('never sets the editor pending template', async () => {
    const { deps } = dung()
    const r = taoVideoDub(deps, Y_IN)
    if (!r.ok) throw new Error('refused')
    await r.xong
    expect(setPendingTemplate).not.toHaveBeenCalled()
  })

  it('titles the page with a non-empty tieuDe', () => {
    const { deps, workspace } = dung()
    taoVideoDub(deps, { ...Y_IN, tieuDe: ' Tên thật ' })
    expect(listPages(workspace.doc).find((p) => p.id === 'p1')?.title).toBe('Tên thật')
  })

  it('a blank tieuDe falls back to the template name', () => {
    const { deps, workspace } = dung()
    taoVideoDub(deps, { ...Y_IN, tieuDe: '  ' })
    expect(listPages(workspace.doc).find((p) => p.id === 'p1')?.title).toBe('Learn — video YouTube')
  })
})
