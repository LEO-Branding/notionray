import { StrictMode, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { installBlocknotePolyfills } from '../../../test/blocknoteJsdomPolyfills'
import { blocksIntoFragment } from '../../../collab/conversion'
import type { PageMeta } from '../../../collab/workspace'
import type { TaskTrang } from '../../../ai/taskTrang'
import { COPY_LOI_TASK } from '../../../ai/taskApi'
import { HAN_TAI_TRANG_MS, NHIP_POLL_TASK_MS, useDuLieuVideo } from './useDuLieuVideo'

installBlocknotePolyfills()

const mocks = vi.hoisted(() => ({
  openDoc: vi.fn(),
  waitProviderSynced: vi.fn(),
  layTasksTrang: vi.fn(),
  theoDoiTaskAi: vi.fn(),
  nemKhiDoc: false,
}))
vi.mock('../../../collab/conversion', async (orig) => {
  const m = await orig<typeof import('../../../collab/conversion')>()
  return {
    ...m,
    fragmentToBlocks: (...a: Parameters<typeof m.fragmentToBlocks>) => {
      if (mocks.nemKhiDoc) throw new Error('boom')
      return m.fragmentToBlocks(...a)
    },
  }
})
vi.mock('../../../collab/docManager', () => ({
  openDoc: mocks.openDoc,
  waitProviderSynced: mocks.waitProviderSynced,
}))
vi.mock('../../../ai/taskApi', async (orig) => ({
  ...(await orig<typeof import('../../../ai/taskApi')>()),
  layTasksTrang: mocks.layTasksTrang,
  theoDoiTaskAi: mocks.theoDoiTaskAi,
}))

const VID = 'dQw4w9WgXcQ'
const o = (t: string) => [{ type: 'text', text: t, styles: {} }]
const bang = (hang: string[][]) => ({
  type: 'table',
  content: { type: 'tableContent', rows: [['Thời gian', 'Gốc', 'Tiếng Việt'], ...hang].map((cells) => ({ cells: cells.map(o) })) },
})
const ytDe = (id: string) => ({ type: 'youtube', props: { source: JSON.stringify({ url: `https://youtu.be/${id}`, videoId: id }) } })
const yt = ytDe(VID)
const VID2 = 'aqz-KE-bpKQ'
const nguonDub = (giong: string, soSegment = 1, videoId = VID) => JSON.stringify({
  videoId, giong, taoLuc: '2026-09-19T00:00:00.000Z', files: [{ id: 'f', url: '/api/files/f', ms: 1000 }],
  segments: Array.from({ length: soSegment }, (_, i) => ({ i, file: 0, offset: 0, dur: 1, playStart: i, playDur: 1 })),
})
const dub = (giong: string, soSegment = 1, videoId = VID) => ({ type: 'dubtrack', props: { source: nguonDub(giong, soSegment, videoId) } })
const HANG2 = [['00:00.0–00:01.0', 'Hello', 'Xin chào'], ['00:01.0–00:02.0', 'Bye', 'Tạm biệt']]
// An id the app no longer offers (stored on old pages): still listed, labelled as a legacy voice.
const BV421 = 'BV421_vivn_streaming'

function dungDoc(blocks: object[]) {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  if (blocks.length > 0) {
    blocksIntoFragment(blocks.map((b, i) => ({ id: `b${i}`, children: [], ...b })) as never, fragment)
  }
  const release = vi.fn()
  let xong!: () => void
  const whenLoaded = new Promise<void>((r) => { xong = r })
  mocks.openDoc.mockReturnValue({ name: 'page:p1', doc, provider: null, whenLoaded, release })
  return { doc, fragment, release, xongNap: xong }
}
const nap = (blocks: object[]) => {
  const d = dungDoc(blocks)
  d.xongNap()
  return d
}

const trang: PageMeta = { id: 'p1', title: 'Video của tôi', order: 0, createdAt: '2026-01-01T00:00:00.000Z' }
const NGOAI = { trang, daNapTrang: true, giongLocal: [] as { id: string; ten: string }[] }
const dung = (ngoai: Parameters<typeof useDuLieuVideo>[1] = NGOAI, strict = false) =>
  renderHook(() => useDuLieuVideo({ loai: 'trang', pageId: 'p1' }, ngoai), {
    wrapper: strict ? ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode> : undefined,
  })
const task = (p: Partial<TaskTrang> & Pick<TaskTrang, 'id' | 'loai' | 'trangThai'>): TaskTrang => ({
  loi: null, createdAt: '2026-10-30T00:00:00.000Z', ...p,
})

beforeEach(() => {
  localStorage.clear()
  mocks.nemKhiDoc = false
  mocks.openDoc.mockReset()
  mocks.waitProviderSynced.mockReset().mockResolvedValue(true)
  mocks.layTasksTrang.mockReset().mockResolvedValue([])
  mocks.theoDoiTaskAi.mockReset().mockReturnValue(vi.fn())
})
afterEach(() => vi.useRealTimers())

describe('useDuLieuVideo — page data', () => {
  it('youtube + table (2 rows) + dubtracks BV421 and alloy → doan 2, cacBan names, plays the last', async () => {
    nap([yt, bang(HANG2), dub(BV421), dub('alloy')])
    const { result } = dung()
    await waitFor(() => expect(result.current.dangTai).toBe(false))
    const r = result.current
    expect(r.loi).toBeNull()
    expect(r.videoId).toBe(VID)
    expect(r.tieuDe).toBe('Video của tôi')
    expect(r.doan?.map((d) => d.viet)).toEqual(['Xin chào', 'Tạm biệt'])
    expect(r.cacBan.map((b) => b.ten)).toEqual(['Giọng cũ', 'alloy'])
    expect(r.dubtrackPhat?.giong).toBe('alloy')
  })

  it('empty fragment, whenLoaded pending → dangTai true, loi null', async () => {
    dungDoc([])
    const { result } = dung()
    await act(async () => { await Promise.resolve() })
    expect(result.current.dangTai).toBe(true)
    expect(result.current.loi).toBeNull()
  })

  it('empty fragment after whenLoaded and provider sync → loi khong_mo_duoc', async () => {
    nap([])
    const { result } = dung()
    await waitFor(() => expect(result.current.loi).toBe('khong_mo_duoc'))
    expect(result.current.dangTai).toBe(false)
    expect(mocks.waitProviderSynced).toHaveBeenCalledWith(expect.anything(), HAN_TAI_TRANG_MS)
  })

  it('empty fragment after a successful sync → lyDoLoi rong_sau_dong_bo', async () => {
    nap([])
    const { result } = dung()
    await waitFor(() => expect(result.current.loi).toBe('khong_mo_duoc'))
    expect(result.current.lyDoLoi).toBe('rong_sau_dong_bo')
  })

  it('empty fragment after the provider sync TIMED OUT → lyDoLoi het_gio, not empty-after-sync', async () => {
    nap([])
    mocks.waitProviderSynced.mockResolvedValue(false)
    const { result } = dung()
    await waitFor(() => expect(result.current.loi).toBe('khong_mo_duoc'))
    expect(result.current.lyDoLoi).toBe('het_gio')
  })

  it('a fragment that cannot be converted → lyDoLoi loi_doc', async () => {
    nap([yt])
    const logErr = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.nemKhiDoc = true
    try {
      const { result } = dung()
      await waitFor(() => expect(result.current.loi).toBe('khong_mo_duoc'))
      expect(result.current.lyDoLoi).toBe('loi_doc')
    } finally {
      mocks.nemKhiDoc = false
      logErr.mockRestore()
    }
  })

  it('empty fragment stays "loading" while the provider has not synced', async () => {
    nap([])
    let sync!: (v: boolean) => void
    mocks.waitProviderSynced.mockReturnValue(new Promise<boolean>((r) => { sync = r }))
    const { result } = dung()
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(result.current.dangTai).toBe(true)
    await act(async () => { sync(true) })
    await waitFor(() => expect(result.current.loi).toBe('khong_mo_duoc'))
  })

  it('meta deletedAt set, or meta absent once daNapTrang → khong_mo_duoc', async () => {
    nap([yt])
    const xoa = dung({ ...NGOAI, trang: { ...trang, deletedAt: '2026-10-01T00:00:00.000Z' } })
    expect(xoa.result.current.loi).toBe('khong_mo_duoc')
    const vang = dung({ ...NGOAI, trang: null })
    expect(vang.result.current.loi).toBe('khong_mo_duoc')
    const chuaNap = dung({ ...NGOAI, trang: null, daNapTrang: false })
    expect(chuaNap.result.current.loi).toBeNull()
    expect(chuaNap.result.current.dangTai).toBe(true)
  })

  it('no youtube block → khong_co_video; youtube without table → doan null', async () => {
    nap([{ type: 'paragraph', content: o('xin chào') }])
    const a = dung()
    await waitFor(() => expect(a.result.current.loi).toBe('khong_co_video'))
    a.unmount()

    nap([yt])
    const b = dung()
    await waitFor(() => expect(b.result.current.dangTai).toBe(false))
    expect(b.result.current.loi).toBeNull()
    expect(b.result.current.doan).toBeNull()
    expect(b.result.current.videoId).toBe(VID)
  })

  it('never writes the page doc', async () => {
    const { doc, fragment } = nap([yt, bang(HANG2)])
    const goc = fragment.get(0) as Y.XmlElement
    const nhom = (goc.nodeName === 'blockGroup' ? goc : goc.firstChild) as Y.XmlElement
    const la = new Y.XmlElement('blockContainer')
    la.insert(0, [new Y.XmlElement('khongCoTrongSchema')])
    nhom.push([la])
    const spy = vi.fn()
    doc.on('update', spy)
    const { result } = dung()
    await waitFor(() => expect(result.current.dangTai).toBe(false))
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) })
    expect(result.current.doan).toHaveLength(2)
    expect(spy).not.toHaveBeenCalled()
    // `toString` lowercases node names.
    expect(fragment.toString()).toContain('khongcotrongschema')
  })

  it('unmount releases the handle (StrictMode double mount releases both)', async () => {
    const d = nap([yt])
    const { result, unmount } = dung(NGOAI, true)
    await waitFor(() => expect(result.current.dangTai).toBe(false))
    unmount()
    expect(d.release).toHaveBeenCalledTimes(mocks.openDoc.mock.calls.length)
  })

  it('chonBan persists localStorage "dub.giong.p1"; a remount plays that voice', async () => {
    nap([yt, bang(HANG2), dub(BV421), dub('alloy')])
    const a = dung()
    await waitFor(() => expect(a.result.current.dangTai).toBe(false))
    act(() => a.result.current.chonBan(BV421))
    expect(localStorage.getItem('dub.giong.p1')).toBe(BV421)
    expect(a.result.current.dubtrackPhat?.giong).toBe(BV421)
    a.unmount()

    nap([yt, bang(HANG2), dub(BV421), dub('alloy')])
    const b = dung()
    await waitFor(() => expect(b.result.current.dangTai).toBe(false))
    expect(b.result.current.dubtrackPhat?.giong).toBe(BV421)
  })
})

describe('useDuLieuVideo — live updates and page switch', () => {
  it('an update after the empty-doc error re-reads within the debounce window', async () => {
    const { fragment } = nap([])
    const { result } = dung()
    await waitFor(() => expect(result.current.loi).toBe('khong_mo_duoc'))
    blocksIntoFragment(
      [yt, bang(HANG2)].map((b, i) => ({ id: `b${i}`, children: [], ...b })) as never,
      fragment,
    )
    await waitFor(() => expect(result.current.videoId).toBe(VID), { timeout: 1500 })
    expect(result.current.loi).toBeNull()
    expect(result.current.doan).toHaveLength(2)
  })

  it('pageId p1 → p2 drops p1 partial, progress, voice pick and watcher', async () => {
    const blocksDe = (b: object[]) => b.map((x, i) => ({ id: `b${i}`, children: [], ...x }))
    const docs: Record<string, ReturnType<typeof vi.fn>> = {}
    const moDoc = (ten: string, blocks: object[]) => {
      const doc = new Y.Doc()
      blocksIntoFragment(blocksDe(blocks) as never, doc.getXmlFragment('document-store'))
      const release = vi.fn()
      docs[ten] = release
      return { name: ten, doc, provider: null, whenLoaded: Promise.resolve(), release }
    }
    mocks.openDoc.mockImplementation((ten: string) =>
      ten === 'page:p1'
        ? moDoc(ten, [yt, bang(HANG2), dub('alloy'), dub(BV421)])
        : moDoc(ten, [ytDe(VID2), bang(HANG2), dub('echo', 1, VID2), dub('nova', 1, VID2)]))
    localStorage.setItem('dub.giong.p1', 'alloy')
    localStorage.setItem('dub.giong.p2', 'echo')
    mocks.layTasksTrang.mockImplementation(async (id: string) =>
      id === 'p1' ? [task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })] : [])
    const huy = vi.fn()
    let tienDo!: (k: unknown) => void
    let ketThuc!: (kq: { loai: 'xong' }) => void
    mocks.theoDoiTaskAi.mockImplementation((_id: string, fin: typeof ketThuc, _ms: number, t: typeof tienDo) => {
      ketThuc = fin
      tienDo = t
      return huy
    })
    const { result, rerender } = renderHook(
      ({ id }) => useDuLieuVideo({ loai: 'trang', pageId: id }, NGOAI),
      { initialProps: { id: 'p1' } },
    )
    await waitFor(() => expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1))
    await act(async () => { tienDo(JSON.parse(nguonDub('alloy', 1))) })
    await waitFor(() => expect(result.current.trangThaiTask.loai).toBe('long_tieng'))
    expect(result.current.dubtrackPhat?.giong).toBe('alloy')

    rerender({ id: 'p2' })
    expect(result.current.trangThaiTask).toEqual({ loai: 'khong' })
    await waitFor(() => expect(result.current.videoId).toBe(VID2))
    // p2's own saved voice seeds playback, not the default (last) dub and not p1's pick.
    await waitFor(() => expect(result.current.dubtrackPhat?.giong).toBe('echo'))
    expect(result.current.dangSinh).toBe(false)
    expect(result.current.trangThaiTask).toEqual({ loai: 'khong' })
    expect(huy).toHaveBeenCalledTimes(1)
    expect(docs['page:p1']).toHaveBeenCalled()
    expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1)
    expect(huy).toHaveBeenCalledTimes(1)
  })

  it('a partial the viewer switched away from on p1 does not stop the next page partial from being selected', async () => {
    const moDoc = (ten: string, blocks: object[]) => {
      const doc = new Y.Doc()
      blocksIntoFragment(blocks.map((x, i) => ({ id: `b${i}`, children: [], ...x })) as never, doc.getXmlFragment('document-store'))
      return { name: ten, doc, provider: null, whenLoaded: Promise.resolve(), release: vi.fn() }
    }
    mocks.openDoc.mockImplementation((ten: string) =>
      ten === 'page:p1' ? moDoc(ten, [yt, bang(HANG2), dub('alloy')]) : moDoc(ten, [yt, bang(HANG2), dub('nova')]))
    mocks.layTasksTrang.mockImplementation(async () => [task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })])
    const tienDos: Record<string, (k: unknown) => void> = {}
    mocks.theoDoiTaskAi.mockImplementation((id: string, _f: unknown, _ms: number, t: (k: unknown) => void) => {
      tienDos[id] = t
      return vi.fn()
    })
    const { result, rerender } = renderHook(
      ({ id }) => useDuLieuVideo({ loai: 'trang', pageId: id }, NGOAI),
      { initialProps: { id: 'p1' } },
    )
    await waitFor(() => expect(tienDos.t1).toBeDefined())
    await act(async () => { tienDos.t1(JSON.parse(nguonDub('echo', 1))) })
    await waitFor(() => expect(result.current.dubtrackDangSinh?.giong).toBe('echo'))
    act(() => result.current.chonBan('alloy'))
    expect(result.current.dubtrackPhat?.giong).toBe('alloy')

    mocks.layTasksTrang.mockImplementation(async () => [task({ id: 't2', loai: 'long_tieng', trangThai: 'dang_chay' })])
    rerender({ id: 'p2' })
    await waitFor(() => expect(tienDos.t2).toBeDefined())
    await act(async () => { tienDos.t2(JSON.parse(nguonDub('nova', 2))) })
    await waitFor(() => expect(result.current.dubtrackPhat?.segments).toHaveLength(2))
    expect(result.current.dangSinh).toBe(true)
  })
})

describe('useDuLieuVideo — tasks', () => {
  it('newest phu_de dang_chay → { loai: "phu_de" }', async () => {
    nap([yt])
    mocks.layTasksTrang.mockResolvedValue([
      task({ id: 't2', loai: 'phu_de', trangThai: 'dang_chay' }),
      task({ id: 't1', loai: 'long_tieng', trangThai: 'xong' }),
    ])
    const { result } = dung()
    await waitFor(() => expect(result.current.trangThaiTask).toEqual({ loai: 'phu_de' }))
    expect(mocks.theoDoiTaskAi).not.toHaveBeenCalled()
  })

  it('newest long_tieng dang_chay + ketQuaTam 2 of 5 rows → tienDo 2/5, dangSinh', async () => {
    nap([yt, bang(Array.from({ length: 5 }, (_, i) => [`00:0${i}.0–00:0${i + 1}.0`, 'a', 'b']))])
    mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })])
    mocks.theoDoiTaskAi.mockImplementation((_id: string, _fin: unknown, _ms: number, onTienDo: (k: unknown) => void) => {
      onTienDo(JSON.parse(nguonDub('alloy', 2)))
      return vi.fn()
    })
    const { result } = dung()
    await waitFor(() => expect(result.current.trangThaiTask).toEqual({ loai: 'long_tieng', tienDo: { xong: 2, tong: 5 } }))
    expect(result.current.dangSinh).toBe(true)
    expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1)
    expect(mocks.theoDoiTaskAi.mock.calls[0][0]).toBe('t1')
    expect(mocks.theoDoiTaskAi.mock.calls[0][2]).toBe(5000)
  })

  it('a failed task without a code → a full sentence', async () => {
    nap([yt])
    mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'phu_de', trangThai: 'loi', loi: null })])
    const { result } = dung()
    await waitFor(() => expect(result.current.trangThaiTask.loai).toBe('loi'))
    expect(result.current.trangThaiTask).toMatchObject({ thongBao: 'Có lỗi khi xử lý video, thử lại sau.' })
  })

  it('newest long_tieng loi het_luot_ngay → loi with the copy sentence', async () => {
    nap([yt])
    mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'long_tieng', trangThai: 'loi', loi: 'het_luot_ngay' })])
    const { result } = dung()
    await waitFor(() => expect(result.current.trangThaiTask.loai).toBe('loi'))
    expect(result.current.trangThaiTask).toEqual({
      loai: 'loi', loaiTask: 'long_tieng', ma: 'het_luot_ngay', thongBao: COPY_LOI_TASK.het_luot_ngay,
    })
  })

  it('a watched dub ending refreshes the tasks once and is watched once per id', async () => {
    nap([yt])
    mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })])
    let ketThuc!: (kq: { loai: 'xong' }) => void
    mocks.theoDoiTaskAi.mockImplementation((_id: string, fin: typeof ketThuc) => {
      ketThuc = fin
      return vi.fn()
    })
    const { result } = dung()
    await waitFor(() => expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1))
    const truoc = mocks.layTasksTrang.mock.calls.length
    mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'long_tieng', trangThai: 'xong' })])
    await act(async () => { ketThuc({ loai: 'xong' }) })
    await waitFor(() => expect(result.current.trangThaiTask).toEqual({ loai: 'khong' }))
    expect(mocks.layTasksTrang.mock.calls.length).toBeGreaterThan(truoc)
    expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1)
  })

  it('polls every NHIP_POLL_TASK_MS while live; unmount cancels the watcher and the poll', async () => {
    nap([yt])
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })])
    const huy = vi.fn()
    mocks.theoDoiTaskAi.mockReturnValue(huy)
    const { result, unmount } = dung()
    await waitFor(() => expect(result.current.trangThaiTask.loai).toBe('long_tieng'))
    const truoc = mocks.layTasksTrang.mock.calls.length
    await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS) })
    expect(mocks.layTasksTrang.mock.calls.length).toBeGreaterThan(truoc)
    unmount()
    expect(huy).toHaveBeenCalled()
    const sau = mocks.layTasksTrang.mock.calls.length
    await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS * 3) })
    expect(mocks.layTasksTrang.mock.calls.length).toBe(sau)
  })

  it('phu_de dang_chay → xong before the chained long_tieng row exists: one more read finds it and the watcher starts', async () => {
    nap([yt])
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mocks.layTasksTrang.mockResolvedValue([task({ id: 'p', loai: 'phu_de', trangThai: 'dang_chay' })])
    const { result } = dung()
    await waitFor(() => expect(result.current.trangThaiTask).toEqual({ loai: 'phu_de' }))
    mocks.layTasksTrang.mockResolvedValue([task({ id: 'p', loai: 'phu_de', trangThai: 'xong' })])
    await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS) })
    await waitFor(() => expect(result.current.trangThaiTask).toEqual({ loai: 'khong' }))
    mocks.layTasksTrang.mockResolvedValue([
      task({ id: 'l', loai: 'long_tieng', trangThai: 'dang_chay' }),
      task({ id: 'p', loai: 'phu_de', trangThai: 'xong' }),
    ])
    await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS) })
    await waitFor(() => expect(result.current.trangThaiTask.loai).toBe('long_tieng'))
    expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1)
    expect(mocks.theoDoiTaskAi.mock.calls[0][0]).toBe('l')
  })

  it('doan going from null to non-null refreshes the tasks once', async () => {
    const d = nap([yt])
    const { result } = dung()
    await waitFor(() => expect(result.current.videoId).toBe(VID))
    expect(result.current.doan).toBeNull()
    const truoc = mocks.layTasksTrang.mock.calls.length
    blocksIntoFragment(
      [yt, bang(HANG2)].map((b, i) => ({ id: `b${i}`, children: [], ...b })) as never,
      d.fragment,
    )
    await waitFor(() => expect(result.current.doan).not.toBeNull(), { timeout: 1500 })
    await waitFor(() => expect(mocks.layTasksTrang.mock.calls.length).toBeGreaterThan(truoc))
  })

  it('no live task → one read at mount, no polling', async () => {
    nap([yt])
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = dung()
    await waitFor(() => expect(mocks.layTasksTrang).toHaveBeenCalledTimes(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS * 3) })
    expect(mocks.layTasksTrang).toHaveBeenCalledTimes(1)
    expect(result.current.trangThaiTask).toEqual({ loai: 'khong' })
  })

  it('exposes the newest relevant row id, every row id, and whether the first read landed', async () => {
    nap([yt])
    mocks.layTasksTrang.mockResolvedValue([
      task({ id: 'n3', loai: 'viet_bai', trangThai: 'xong' }),
      task({ id: 'n2', loai: 'long_tieng', trangThai: 'xong' }),
      task({ id: 'n1', loai: 'phu_de', trangThai: 'xong' }),
    ])
    const { result } = dung()
    expect(result.current.daDocTask).toBe(false)
    expect(result.current.idTaskMoiNhat).toBeNull()
    await waitFor(() => expect(result.current.daDocTask).toBe(true))
    expect(result.current.idTaskMoiNhat).toBe('n2')
    expect(result.current.idCacTask).toEqual(['n3', 'n2', 'n1'])
  })

  describe('task read failures', () => {
    let logErr: ReturnType<typeof vi.spyOn>
    let logWarn: ReturnType<typeof vi.spyOn>
    beforeEach(() => {
      logErr = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      logWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    })
    afterEach(() => {
      logErr.mockRestore()
      logWarn.mockRestore()
    })

    it('one failed read on a live task, then success → logged, polling continues, no error state', async () => {
      nap([yt])
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const live = [task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })]
      mocks.layTasksTrang.mockResolvedValueOnce(live).mockRejectedValueOnce(new Error('boom')).mockResolvedValue(live)
      const { result } = dung()
      await waitFor(() => expect(result.current.trangThaiTask.loai).toBe('long_tieng'))
      await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS) })
      expect(logWarn).toHaveBeenCalledWith('[dubbing]', expect.any(Error))
      expect(logErr).not.toHaveBeenCalled()
      const truoc = mocks.layTasksTrang.mock.calls.length
      await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS) })
      expect(mocks.layTasksTrang.mock.calls.length).toBeGreaterThan(truoc)
      expect(result.current.matKetNoiTask).toBe(false)
    })

    it('a failing first read retries on the beat when no task is live, then recovers', async () => {
      nap([yt])
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mocks.layTasksTrang.mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue([task({ id: 't1', loai: 'phu_de', trangThai: 'dang_chay' })])
      const { result } = dung()
      await waitFor(() => expect(logWarn).toHaveBeenCalled())
      expect(logErr).not.toHaveBeenCalled()
      expect(result.current.trangThaiTask).toEqual({ loai: 'khong' })
      await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS) })
      await waitFor(() => expect(result.current.trangThaiTask).toEqual({ loai: 'phu_de' }))
      expect(result.current.matKetNoiTask).toBe(false)
    })

    it('three failures in a row → matKetNoiTask, retries stop; lamMoiTask reads again and clears it', async () => {
      nap([yt])
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mocks.layTasksTrang.mockRejectedValue(new Error('401'))
      const { result } = dung()
      await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS * 2) })
      await waitFor(() => expect(result.current.matKetNoiTask).toBe(true))
      expect(mocks.layTasksTrang).toHaveBeenCalledTimes(3)
      expect(logWarn).toHaveBeenCalledTimes(2)
      expect(logErr).toHaveBeenCalledTimes(1)
      expect(logErr).toHaveBeenCalledWith('[dubbing]', expect.any(Error))
      await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS * 3) })
      expect(mocks.layTasksTrang).toHaveBeenCalledTimes(3)
      mocks.layTasksTrang.mockResolvedValue([])
      act(() => result.current.lamMoiTask())
      await waitFor(() => expect(mocks.layTasksTrang).toHaveBeenCalledTimes(4))
      await waitFor(() => expect(result.current.matKetNoiTask).toBe(false))
    })

    it('unmount cancels a pending retry', async () => {
      nap([yt])
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mocks.layTasksTrang.mockRejectedValue(new Error('offline'))
      const { unmount } = dung()
      await waitFor(() => expect(logWarn).toHaveBeenCalled())
      unmount()
      const n = mocks.layTasksTrang.mock.calls.length
      await act(async () => { await vi.advanceTimersByTimeAsync(NHIP_POLL_TASK_MS * 3) })
      expect(mocks.layTasksTrang.mock.calls.length).toBe(n)
    })

    it('a watcher that gives up (boTheoDoi) logs its reason', async () => {
      nap([yt])
      mocks.layTasksTrang.mockResolvedValue([task({ id: 't1', loai: 'long_tieng', trangThai: 'dang_chay' })])
      let fin!: (k: { loai: 'boTheoDoi'; viSao: 'http'; maHttp: number }) => void
      mocks.theoDoiTaskAi.mockImplementation((_id: string, f: typeof fin) => {
        fin = f
        return vi.fn()
      })
      const { result } = dung()
      await waitFor(() => expect(mocks.theoDoiTaskAi).toHaveBeenCalledTimes(1))
      await act(async () => { fin({ loai: 'boTheoDoi', viSao: 'http', maHttp: 500 }) })
      expect(logErr).toHaveBeenCalledWith('[dubbing]', 'http 500')
      expect(result.current.loi).toBeNull()
    })
  })
})
