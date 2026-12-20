import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { createRef, forwardRef } from 'react'
import type { ComponentProps } from 'react'

// jsdom has no Canvas 2D and the library reads `window` at import, so the whole
// module is mocked and props are recorded. The mock must wrap forwardRef and
// assign `ref`: without it React DEV re-invokes the component with empty props
// and ref-driven calls (zoomToFit, centerAt) silently do nothing.
const propsGhi: Record<string, unknown>[] = []
const zoomToFitGhi: number[][] = []
const centerAtGhi: number[][] = []
const zoomGhi: number[][] = []
// Identity by default: graph coordinates equal screen pixels, so the viewport is [0,w]x[0,h].
const s2gMacDinh = (x: number, y: number) => ({ x, y })
let screen2GraphCoords = s2gMacDinh
vi.mock('react-force-graph-2d', () => ({
  default: forwardRef((props: Record<string, unknown>, ref: unknown) => {
    propsGhi.push(props)
    if (ref !== null && typeof ref === 'object')
      (ref as { current: unknown }).current = {
        zoomToFit: (...a: number[]) => { zoomToFitGhi.push(a) },
        centerAt: (...a: number[]) => { centerAtGhi.push(a) },
        zoom: (...a: number[]) => {
          if (a.length === 0) return 2
          zoomGhi.push(a)
        },
        screen2GraphCoords: (x: number, y: number) => screen2GraphCoords(x, y),
      }
    return <div data-testid="force-graph-mock" />
  }),
}))

// jsdom's getContext is not implemented and logs noise; the sprite itself is covered in bangMauDoThi.test.ts.
vi.mock('./bangMauDoThi', async (orig) => ({
  ...(await orig<typeof import('./bangMauDoThi')>()),
  spritePhatSang: () => ({}),
}))

import DoThiCanvas from './DoThiCanvas'
import { DO_CONG_CAP_NGUOC, type LinkDoThi, type NodeDoThi } from './duLieuDoThi'
import { BE_RONG_HAT_PX, KHOANG_CACH_NHAN, PADDING_FIT, TRAN_BAN_KINH_PX, V_HAT_PX_MOI_KHUNG } from './hinhHocDoThi'
import { NGUONG_BAM_DOI_MS, type DieuKhienCamera, type DuLieuDoThiHienThi } from './rendererDoThi'
import type { TrangThaiNhin } from './rendererDoThi'

const FONT = "'Inter Variable', system-ui, sans-serif"
const nut = (id: string, bac = 1): NodeDoThi => ({ id, ten: `Trang ${id}`, nhomIndex: null, bac, bacVao: 0, bacRa: 0, moCoi: false })
const duLieu: DuLieuDoThiHienThi = {
  nodes: [nut('a', 2), nut('b'), nut('c'), nut('d')],
  links: [
    { source: 'a', target: 'b', loai: 'lienKet', cong: 0 },
    { source: 'b', target: 'c', loai: 'lienKet', cong: DO_CONG_CAP_NGUOC },
    { source: 'c', target: 'd', loai: 'chaCon', cong: 0 },
  ],
  // a,b in cluster 0; c,d in cluster 1; a is the hub of cluster 0
  kq: {
    cheDoCum: 'tuDong',
    cumCua: new Map([['a', 0], ['b', 0], ['c', 1], ['d', 1]]),
    cum: [
      { index: 0, ten: 'A', mau: '#e6c34a', soTrang: 2, hubId: 'a' },
      { index: 1, ten: 'C', mau: '#e8964a', soTrang: 2, hubId: 'c' },
    ],
    hubIds: new Set(['a']),
  },
}
const [lkCung, lkCheo, lkCha] = duLieu.links as [LinkDoThi, LinkDoThi, LinkDoThi]
const tt0: TrangThaiNhin = { hoverId: null, tapTrungId: null, cumCoLap: null }

type Props = ComponentProps<typeof DoThiCanvas>
function props(them: Partial<Props> = {}): Props {
  return {
    duLieu, trangThai: tt0, fontChu: FONT, giamChuyenDong: false, width: 800, height: 600,
    onHover: vi.fn(), onBamNode: vi.fn(), onBamDoiNode: vi.fn(), onBamNen: vi.fn(), ...them,
  }
}
function renderCanvas(them: Partial<Props> = {}) {
  propsGhi.length = 0
  zoomToFitGhi.length = 0
  centerAtGhi.length = 0
  zoomGhi.length = 0
  const p0 = props(them)
  const dk = createRef<DieuKhienCamera>()
  const r = render(<DoThiCanvas ref={dk} {...p0} />)
  const p = propsGhi.at(-1)
  if (p === undefined) throw new Error('mock chưa nhận props')
  return { p, p0, dk, ...r }
}
const fn = <T,>(x: unknown) => x as T

function ctxGia() {
  return {
    drawImage: vi.fn(), arc: vi.fn(), fill: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(),
    fillText: vi.fn(), measureText: () => ({ width: 30 }), moveTo: vi.fn(), lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(), setLineDash: vi.fn(), save: vi.fn(), restore: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    fillStyle: '', strokeStyle: '', lineWidth: 0, globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('DoThiCanvas — renderer 2D sau hợp đồng chung', () => {
  it('hạt giữ cỡ và tốc độ trên MÀN HÌNH: bề rộng và tốc độ chia theo zoom, danh tính ổn định', () => {
    // The mock reports zoom() = 2.
    const { p, rerender, p0 } = renderCanvas()
    const rong = fn<(l: unknown) => number>(p.linkDirectionalParticleWidth)
    const toc = fn<(l: unknown) => number>(p.linkDirectionalParticleSpeed)
    expect(rong(lkCung)).toBeCloseTo(BE_RONG_HAT_PX / Math.SQRT2, 10)
    const dai100 = { ...lkCung, source: { x: 0, y: 0 }, target: { x: 100, y: 0 } }
    expect(toc(dai100)).toBeCloseTo(V_HAT_PX_MOI_KHUNG / 200, 10)
    // Not yet resolved to node objects (ids): length counts as 1 and the speed is clamped.
    expect(toc(lkCung)).toBe(0.05)
    // Coincident endpoints must not divide by zero.
    expect(toc({ ...lkCung, source: { x: 3, y: 3 }, target: { x: 3, y: 3 } })).toBeLessThanOrEqual(0.05)
    expect(toc({ ...lkCung, source: { x: 0, y: 0 }, target: { x: 1e9, y: 0 } })).toBe(0.001)
    rerender(<DoThiCanvas {...p0} trangThai={{ hoverId: 'a', tapTrungId: null, cumCoLap: null }} />)
    expect(propsGhi.at(-1)!.linkDirectionalParticleWidth).toBe(p.linkDirectionalParticleWidth)
    expect(propsGhi.at(-1)!.linkDirectionalParticleSpeed).toBe(p.linkDirectionalParticleSpeed)
  })
  it('graphData giữ nguyên danh tính khi hover/tập trung đổi', () => {
    const { p, rerender, p0 } = renderCanvas()
    rerender(<DoThiCanvas {...p0} trangThai={{ hoverId: 'a', tapTrungId: 'b', cumCoLap: null }} />)
    expect(propsGhi.at(-1)!.graphData).toBe(p.graphData)
    expect(propsGhi.at(-1)!.graphData).toBe(duLieu)
  })
  it('bấm một lần → onBamNode; hai lần trong 350ms → onBamDoiNode; hai lần cách 400ms → hai onBamNode', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
    const { p, p0 } = renderCanvas()
    const bam = fn<(n: unknown) => void>(p.onNodeClick)
    bam(duLieu.nodes[0])
    expect(p0.onBamNode).toHaveBeenCalledTimes(1)
    vi.setSystemTime(1_000_200)
    bam(duLieu.nodes[0])
    expect(p0.onBamDoiNode).toHaveBeenCalledWith('a')
    expect(p0.onBamNode).toHaveBeenCalledTimes(1)
    vi.setSystemTime(1_001_000)
    bam(duLieu.nodes[1])
    vi.setSystemTime(1_001_400)
    bam(duLieu.nodes[1])
    expect(p0.onBamNode).toHaveBeenCalledTimes(3)
    expect(p0.onBamDoiNode).toHaveBeenCalledTimes(1)
  })
  it('bấm nền ngay sau khi bấm node (trong ngưỡng bấm đôi) → không bỏ tập trung', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
    const { p, p0 } = renderCanvas()
    fn<(n: unknown) => void>(p.onNodeClick)(duLieu.nodes[0])
    vi.setSystemTime(1_000_000 + NGUONG_BAM_DOI_MS - 50)
    fn<() => void>(p.onBackgroundClick)()
    expect(p0.onBamNen).not.toHaveBeenCalled()
    vi.setSystemTime(1_000_000 + NGUONG_BAM_DOI_MS + 50)
    fn<() => void>(p.onBackgroundClick)()
    expect(p0.onBamNen).toHaveBeenCalledTimes(1)
  })
  it('hover và bấm nền chuyển tiếp lên props', () => {
    const { p, p0 } = renderCanvas()
    fn<(n: unknown) => void>(p.onNodeHover)(duLieu.nodes[2])
    fn<(n: unknown) => void>(p.onNodeHover)(null)
    fn<() => void>(p.onBackgroundClick)()
    expect(p0.onHover).toHaveBeenNthCalledWith(1, 'c')
    expect(p0.onHover).toHaveBeenNthCalledWith(2, null)
    expect(p0.onBamNen).toHaveBeenCalledTimes(1)
  })
  it('hạt sáng: liên kết khác cụm 2, cạnh của node đang hover 3, cùng cụm 0; giảm chuyển động 0', () => {
    const { p } = renderCanvas()
    const hat = fn<(l: unknown) => number>(p.linkDirectionalParticles)
    expect(hat(lkCheo)).toBe(2)
    expect(hat(lkCung)).toBe(0)
    expect(hat(lkCha)).toBe(0)
    const { p: ph } = renderCanvas({ trangThai: { ...tt0, hoverId: 'a' } })
    const hatH = fn<(l: unknown) => number>(ph.linkDirectionalParticles)
    expect(hatH(lkCung)).toBe(3)
    expect(hatH(lkCheo)).toBe(2)
    const { p: pg } = renderCanvas({ giamChuyenDong: true, trangThai: { ...tt0, hoverId: 'a' } })
    const hatG = fn<(l: unknown) => number>(pg.linkDirectionalParticles)
    for (const l of duLieu.links) expect(hatG(l)).toBe(0)
  })
  it('hover đổi: accessor hạt giữ danh tính, chỉ cạnh chạm tâm cũ/mới đổi hạt', () => {
    // force-graph rebuilds every link's photon list (restarting all particles) whenever
    // the accessor identity changes, so hover must touch only the centre's links.
    type CoHat = LinkDoThi & { __photons?: object[] }
    const links = duLieu.links.map((l) => ({ ...l })) as CoHat[]
    const d = { ...duLieu, links }
    const [cung, cheo, cha] = links
    const { p, p0, rerender } = renderCanvas({ duLieu: d })
    // As updDataPhotons seeds them: the cross-cluster link already has 2 particles in flight.
    const hatCheo = [{ __progressRatio: 0.4 }, { __progressRatio: 0.9 }]
    cheo.__photons = hatCheo
    rerender(<DoThiCanvas {...p0} duLieu={d} trangThai={{ ...tt0, hoverId: 'a' }} />)
    expect(propsGhi.at(-1)!.linkDirectionalParticles).toBe(p.linkDirectionalParticles)
    expect(cung.__photons).toHaveLength(3)
    expect(cheo.__photons).toBe(hatCheo)
    expect(cha.__photons).toBeUndefined()
    rerender(<DoThiCanvas {...p0} duLieu={d} trangThai={{ ...tt0, tapTrungId: 'c' }} />)
    expect(propsGhi.at(-1)!.linkDirectionalParticles).toBe(p.linkDirectionalParticles)
    expect(cung.__photons).toBeUndefined()
    expect(cheo.__photons).toHaveLength(3)
    expect(cha.__photons).toHaveLength(3)
    rerender(<DoThiCanvas {...p0} duLieu={d} trangThai={tt0} />)
    expect(cheo.__photons).toHaveLength(2)
    expect(cha.__photons).toBeUndefined()
  })
  it('giảm chuyển động: đổi hover không thêm hạt', () => {
    const links = duLieu.links.map((l) => ({ ...l })) as (LinkDoThi & { __photons?: object[] })[]
    const d = { ...duLieu, links }
    const { p0, rerender } = renderCanvas({ duLieu: d, giamChuyenDong: true })
    rerender(<DoThiCanvas {...p0} duLieu={d} trangThai={{ ...tt0, hoverId: 'a' }} />)
    for (const l of links) expect(l.__photons).toBeUndefined()
  })
  it('không còn mũi tên', () => {
    const { p } = renderCanvas()
    const mt = p.linkDirectionalArrowLength as ((l: unknown) => number) | undefined
    expect(mt === undefined || mt(lkCung) === 0).toBe(true)
  })
  it('giảm chuyển động: warmup 200 / cooldown 0 / autoPauseRedraw true; bình thường 0 / 200 / false', () => {
    const { p: bt } = renderCanvas()
    const { p: giam } = renderCanvas({ giamChuyenDong: true })
    expect([bt.warmupTicks, bt.cooldownTicks, bt.autoPauseRedraw]).toEqual([0, 200, false])
    expect([giam.warmupTicks, giam.cooldownTicks, giam.autoPauseRedraw]).toEqual([200, 0, true])
  })
  it('zoomToFit ở lần dừng engine đầu tiên và sau mỗi lần tập node hiển thị đổi', () => {
    const { p, p0, dk, rerender } = renderCanvas()
    fn<() => void>(p.onEngineStop)()
    fn<() => void>(p.onEngineStop)()
    expect(zoomToFitGhi).toEqual([[600, PADDING_FIT]])
    // Same node ids, new arrays (e.g. the parent–child switch adds links): no refit.
    rerender(<DoThiCanvas ref={dk} {...p0} duLieu={{ ...duLieu, nodes: [...duLieu.nodes], links: [] }} />)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(1)
    // Local mode / orphan toggle changes the visible set: fit once the new layout settles.
    rerender(<DoThiCanvas ref={dk} {...p0} duLieu={{ ...duLieu, nodes: duLieu.nodes.slice(0, 2) }} />)
    expect(zoomToFitGhi).toHaveLength(1)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(zoomToFitGhi).toEqual([[600, PADDING_FIT], [600, PADDING_FIT]])
    const { p: g } = renderCanvas({ giamChuyenDong: true })
    fn<() => void>(g.onEngineStop)()
    expect(zoomToFitGhi).toEqual([[0, PADDING_FIT]])
  })
  it('giảm chuyển động: máy dừng trước khi đo được khung (width 0) → vừa khung khi có kích thước', () => {
    // Measured on production: the first open after a reload stops the engine at width 0,
    // zoomToFit clamped the camera to minZoom 0.01 and the graph stayed a dot.
    const { p, p0, dk, rerender } = renderCanvas({ giamChuyenDong: true, width: 0, height: 0 })
    fn<() => void>(p.onEngineStop)()
    expect(zoomToFitGhi).toEqual([])
    rerender(<DoThiCanvas ref={dk} {...p0} width={1165} height={650} />)
    expect(zoomToFitGhi).toEqual([[0, PADDING_FIT]])
  })
  it('idTamHien: mồ côi tạm hiện rồi bỏ → tập id không đổi, không vừa khung lại', () => {
    const z = nut('z')
    const { p, p0, dk, rerender } = renderCanvas({ duLieu: { ...duLieu, nodes: [...duLieu.nodes, z], idTamHien: 'z' } })
    fn<() => void>(p.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(1)
    rerender(<DoThiCanvas ref={dk} {...p0} duLieu={{ ...duLieu, idTamHien: null }} />)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(1)
  })
  // With OS reduced motion (the owner's setup) the engine stops at once; same rule.
  it.each([false, true])('đồng bộ thêm trang khi đang tập trung (giảm chuyển động=%s) → camera đứng yên', (giam) => {
    const tt: TrangThaiNhin = { ...tt0, tapTrungId: 'a' }
    const goc = { ...duLieu, khoaNhin: 'all|false' }
    const { p, p0, dk, rerender } = renderCanvas({ giamChuyenDong: giam, trangThai: tt, duLieu: goc })
    fn<() => void>(p.onEngineStop)()
    zoomToFitGhi.length = 0
    rerender(<DoThiCanvas ref={dk} {...p0} duLieu={{ ...goc, nodes: [...goc.nodes, nut('e')] }} />)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(zoomToFitGhi).toEqual([])
    // A view change (local mode, filters) still refits.
    rerender(<DoThiCanvas ref={dk} {...p0} duLieu={{ ...goc, nodes: goc.nodes.slice(0, 2), khoaNhin: 'cb:a:1|false' }} />)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(1)
  })
  it.each([
    ['pointerdown', (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['wheel', (el: Element) => el.dispatchEvent(new Event('wheel', { bubbles: true }))],
    ['phong', (_el: Element, dk: DieuKhienCamera) => dk.phong(1.5)],
  ])('người dùng di chuyển camera (%s) sau tick 60 → dừng máy không vừa khung lại', (_ten, hanhDong) => {
    const { p, dk, getByTestId } = renderCanvas()
    for (let i = 0; i < 60; i++) fn<() => void>(p.onEngineTick)()
    expect(zoomToFitGhi).toHaveLength(1)
    hanhDong(getByTestId('force-graph-mock'), dk.current!)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(1)
  })
  it('tập node đổi → bayToi chờ engine dừng rồi bay thay cho vừa khung', () => {
    // Stale coordinates (local mode copies them) would send the camera to where the
    // subgraph sat before forceCenter moved it.
    const nodes = [{ ...nut('a'), x: 11, y: 22 }, { ...nut('b'), x: 1, y: 1 }]
    const { p, p0, dk, rerender } = renderCanvas({ duLieu: { ...duLieu, nodes } })
    fn<() => void>(p.onEngineStop)()
    rerender(<DoThiCanvas ref={dk} {...p0} duLieu={{ ...duLieu, nodes: [nodes[0]] }} />)
    dk.current!.bayToi('a')
    fn<() => void>(propsGhi.at(-1)!.onEngineTick)()
    expect(centerAtGhi).toEqual([])
    nodes[0].x = 50
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    expect(centerAtGhi).toEqual([[50, 22, 800]])
    expect(zoomToFitGhi).toHaveLength(1)
  })
  it('bayToi → centerAt toạ độ node + 800ms; giảm chuyển động → 0ms', () => {
    const nodes = [{ ...nut('a'), x: 11, y: 22 }, nut('b')]
    const { dk, p } = renderCanvas({ duLieu: { ...duLieu, nodes } })
    fn<() => void>(p.onEngineStop)()
    dk.current!.bayToi('a')
    expect(centerAtGhi).toEqual([[11, 22, 800]])
    expect(zoomGhi.at(-1)).toEqual([2.5, 800])
    const { dk: dk2, p: p2 } = renderCanvas({ duLieu: { ...duLieu, nodes }, giamChuyenDong: true })
    fn<() => void>(p2.onEngineStop)()
    dk2.current!.bayToi('a')
    expect(centerAtGhi).toEqual([[11, 22, 0]])
  })
  it('bayToi khi node chưa có toạ độ → bay khi engine tick có toạ độ', () => {
    const a = nut('a')
    const { dk, p } = renderCanvas({ duLieu: { ...duLieu, nodes: [a, nut('b')] } })
    fn<() => void>(p.onEngineStop)()
    dk.current!.bayToi('a')
    expect(centerAtGhi).toEqual([])
    fn<() => void>(p.onEngineTick)()
    expect(centerAtGhi).toEqual([])
    Object.assign(a, { x: 5, y: 6 })
    fn<() => void>(p.onEngineTick)()
    expect(centerAtGhi).toEqual([[5, 6, 800]])
    fn<() => void>(p.onEngineTick)()
    expect(centerAtGhi).toHaveLength(1)
  })
  it('phóng nhân hệ số vào mức zoom hiện tại; vuaKhung gọi zoomToFit', () => {
    const { dk } = renderCanvas()
    dk.current!.phong(1.5)
    expect(zoomGhi).toEqual([[3, 200]])
    dk.current!.vuaKhung()
    expect(zoomToFitGhi).toEqual([[800, PADDING_FIT]])
  })
  it('nodeLabel thoát HTML', () => {
    // force-graph feeds nodeLabel into the tooltip's innerHTML; titles are writable from outside.
    const { p } = renderCanvas()
    expect(fn<(n: unknown) => string>(p.nodeLabel)({ ...nut('x'), ten: '<b>x</b>' })).toBe('&lt;b&gt;x&lt;/b&gt;')
  })
  it('kéo xong thả tự do', () => {
    const { p } = renderCanvas()
    const n: { fx?: number; fy?: number } = { fx: 1, fy: 2 }
    fn<(n: unknown) => void>(p.onNodeDragEnd)(n)
    expect(n.fx).toBeUndefined()
    expect(n.fy).toBeUndefined()
    expect(p.enableNodeDrag).toBe(true)
  })
  it('cạnh giữ độ cong từ `cong`, nền trong suốt', () => {
    const { p } = renderCanvas()
    expect(fn<(l: unknown) => number>(p.linkCurvature)(lkCheo)).toBe(DO_CONG_CAP_NGUOC)
    expect(p.backgroundColor).toBe('rgba(0,0,0,0)')
  })
  it('toạ độ NaN/Infinity → bỏ qua, không vẽ (createLinearGradient ném lỗi sẽ đóng băng canvas)', () => {
    const nodes = [{ ...nut('a', 2), x: NaN, y: 0 }, { ...nut('b'), x: 0, y: Infinity }, { ...nut('c'), x: 5, y: 5 }]
    const { p } = renderCanvas({ duLieu: { ...duLieu, nodes } })
    const ctx = { ...ctxGia(), createLinearGradient: vi.fn(() => { throw new Error('non-finite') }) }
    fn<(n: unknown, c: unknown, s: number) => void>(p.nodeCanvasObject)(nodes[0], ctx, 1)
    fn<(n: unknown, c: unknown, s: number) => void>(p.nodeCanvasObject)(nodes[1], ctx, 1)
    fn<(n: unknown, m: string, c: unknown, s: number) => void>(p.nodePointerAreaPaint)(nodes[0], '#010203', ctx, 1)
    expect(ctx.drawImage).not.toHaveBeenCalled()
    expect(ctx.arc).not.toHaveBeenCalled()
    // b–c crosses clusters, so it would build a gradient from b's coordinates.
    fn<(l: unknown, c: unknown, s: number) => void>(p.linkCanvasObject)({ ...lkCheo, source: nodes[1], target: nodes[2] }, ctx, 1)
    expect(ctx.stroke).not.toHaveBeenCalled()
    fn<(c: unknown, s: number) => void>(p.onRenderFramePost)(ctx, 3)
    expect(ctx.fillText.mock.calls.map((c) => c[0])).toEqual(['Trang c'])
  })
  it('nodeCanvasObject vẽ hub có quầng', () => {
    const { p } = renderCanvas()
    const ve = fn<(n: unknown, c: unknown, s: number) => void>(p.nodeCanvasObject)
    const ctxHub = ctxGia()
    ve({ ...nut('a', 2), x: 1, y: 2 }, ctxHub, 1)
    expect(ctxHub.drawImage).toHaveBeenCalledTimes(2)
    const ctxLa = ctxGia()
    ve({ ...nut('b'), x: 1, y: 2 }, ctxLa, 1)
    expect(ctxLa.drawImage).toHaveBeenCalledTimes(1)
    expect(ctxLa.arc).toHaveBeenCalled()
  })
  describe('mờ dần khi hover', () => {
    const hoverA: TrangThaiNhin = { hoverId: 'a', tapTrungId: null, cumCoLap: null }
    const alphaQuang = (p: Record<string, unknown>, id: string) => {
      const ctx = ctxGia()
      const luu: number[] = []
      ctx.drawImage = vi.fn(() => { luu.push(ctx.globalAlpha) })
      fn<(n: unknown, c: unknown, s: number) => void>(p.nodeCanvasObject)({ ...nut(id), x: 1, y: 2 }, ctx, 1)
      return luu[0]!
    }
    it('node không kề mờ dần: +75 ms nằm giữa 0.18 và 1, +150 ms đúng 0.18', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
      const { p0, rerender } = renderCanvas()
      expect(alphaQuang(propsGhi.at(-1)!, 'd')).toBe(1)
      rerender(<DoThiCanvas {...p0} trangThai={hoverA} />)
      const p = propsGhi.at(-1)!
      expect(alphaQuang(p, 'd')).toBe(1)
      now.mockReturnValue(1075)
      const giua = alphaQuang(p, 'd')
      expect(giua).toBeGreaterThan(0.18)
      expect(giua).toBeLessThan(1)
      expect(alphaQuang(p, 'b')).toBe(1)
      now.mockReturnValue(1150)
      expect(alphaQuang(p, 'd')).toBe(0.18)
      now.mockRestore()
    })
    it('giảm chuyển động: mờ ngay', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
      const { p0, rerender } = renderCanvas({ giamChuyenDong: true })
      rerender(<DoThiCanvas {...p0} trangThai={hoverA} />)
      expect(alphaQuang(propsGhi.at(-1)!, 'd')).toBe(0.18)
      now.mockRestore()
    })
  })
  describe('veCanh', () => {
    // Endpoints as force-graph hands them over: node objects with coordinates.
    const dat = (l: LinkDoThi, them: Record<string, unknown> = {}) => {
      const o = (id: string, x: number) => ({ ...duLieu.nodes.find((n) => n.id === id)!, x, y: 0 })
      return { ...l, source: o(l.source, 0), target: o(l.target, 10), ...them }
    }
    const ve = (p: Record<string, unknown>, l: unknown, gs = 1) => {
      const ctx = { ...ctxGia(), createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })) }
      fn<(l: unknown, c: unknown, s: number) => void>(p.linkCanvasObject)(l, ctx, gs)
      return ctx
    }

    it('cùng cụm: màu cụm α 0.2, nét liền 0.8px màn hình ở mọi mức zoom', () => {
      const { p } = renderCanvas()
      const c = ve(p, dat(lkCung), 4)
      expect(c.strokeStyle).toBe('rgba(230,195,74,0.2)')
      expect(c.lineWidth).toBeCloseTo(0.8 / 4)
      expect(c.setLineDash).toHaveBeenNthCalledWith(1, [])
      expect(c.createLinearGradient).not.toHaveBeenCalled()
    })
    it('khác cụm: gradient giữa hai màu cụm α 0.3, 1.4px màn hình', () => {
      const { p } = renderCanvas()
      const c = ve(p, dat(lkCheo), 2)
      expect(c.createLinearGradient).toHaveBeenCalledWith(0, 0, 10, 0)
      const g = c.createLinearGradient.mock.results[0].value as { addColorStop: ReturnType<typeof vi.fn> }
      expect(g.addColorStop.mock.calls).toEqual([[0, 'rgba(230,195,74,0.3)'], [1, 'rgba(232,150,74,0.3)']])
      expect(c.lineWidth).toBeCloseTo(1.4 / 2)
    })
    it('cha–con: trung tính α 0.25, nét đứt [3,3] tính bằng px màn hình', () => {
      const { p } = renderCanvas()
      const c = ve(p, dat(lkCha), 3)
      expect(c.strokeStyle).toBe('rgba(138,132,120,0.25)')
      expect(c.setLineDash.mock.calls[0][0]).toEqual([1, 1])
      expect(c.lineWidth).toBeCloseTo(0.8 / 3)
    })
    it('alpha theo đầu mút mờ hơn', () => {
      // Hover a: b is a lit neighbour, c and d are dimmed.
      const { p } = renderCanvas({ trangThai: { ...tt0, hoverId: 'a' } })
      expect(ve(p, dat(lkCung)).strokeStyle).toBe('rgba(230,195,74,0.2)')
      expect(ve(p, dat(lkCha)).strokeStyle).toBe(`rgba(138,132,120,${0.25 * 0.18})`)
      const g = ve(p, dat(lkCheo)).createLinearGradient.mock.results[0].value as { addColorStop: ReturnType<typeof vi.fn> }
      expect(g.addColorStop.mock.calls[0][1]).toBe(`rgba(230,195,74,${0.3 * 0.18})`)
    })
    it('cạnh cong theo __controlPoints của thư viện, không có thì thẳng', () => {
      const { p } = renderCanvas()
      const cong = ve(p, dat(lkCheo, { __controlPoints: [5, 6] }))
      expect(cong.quadraticCurveTo).toHaveBeenCalledWith(5, 6, 10, 0)
      expect(cong.lineTo).not.toHaveBeenCalled()
      const thang = ve(p, dat(lkCung))
      expect(thang.lineTo).toHaveBeenCalledWith(10, 0)
      expect(thang.quadraticCurveTo).not.toHaveBeenCalled()
    })
  })
  it('bán kính trên màn hình có trần: nút vẽ, vùng bấm và lệch nhãn dùng cùng bán kính', () => {
    const hub = { ...nut('a', 200), x: 0, y: 0 }
    const { p } = renderCanvas({ giamChuyenDong: true, duLieu: { ...duLieu, nodes: [hub] } })
    const ctx = ctxGia()
    fn<(n: unknown, c: unknown, s: number) => void>(p.nodeCanvasObject)(hub, ctx, 4)
    expect(ctx.arc.mock.calls[0][2]).toBeCloseTo(TRAN_BAN_KINH_PX / 4)
    const vung = ctxGia()
    fn<(n: unknown, m: string, c: unknown, s: number) => void>(p.nodePointerAreaPaint)(hub, '#010203', vung, 4)
    expect(vung.arc.mock.calls[0][2]).toBeCloseTo(TRAN_BAN_KINH_PX / 4 + 2 / 4)
    const nhan = ctxGia()
    fn<(c: unknown, s: number) => void>(p.onRenderFramePost)(nhan, 4)
    expect(nhan.fillText.mock.calls[0][2]).toBeCloseTo(TRAN_BAN_KINH_PX / 4 + KHOANG_CACH_NHAN)
  })
  it('chỉ hub thở; node thường giữ bán kính theo thời gian', () => {
    const now = vi.spyOn(performance, 'now')
    const { p } = renderCanvas()
    const ve = fn<(n: unknown, c: unknown, s: number) => void>(p.nodeCanvasObject)
    const banKinh = (n: unknown, t: number) => {
      now.mockReturnValue(t)
      const c = ctxGia()
      ve(n, c, 1)
      return c.arc.mock.calls[0][2] as number
    }
    const la = { ...nut('b'), x: 0, y: 0 }
    const hub = { ...nut('a', 2), x: 0, y: 0 }
    expect(banKinh(la, 0)).toBe(banKinh(la, 950))
    expect(banKinh(hub, 0)).not.toBe(banKinh(hub, 950))
    now.mockRestore()
  })
  it('giảm chuyển động: hover/tập trung đổi → yêu cầu vẽ lại tường minh, accessor giữ danh tính', () => {
    const { p, p0, rerender } = renderCanvas({ giamChuyenDong: true })
    zoomGhi.length = 0
    rerender(<DoThiCanvas {...p0} giamChuyenDong trangThai={{ ...tt0, hoverId: 'a' }} />)
    expect(zoomGhi).toEqual([[2]])
    const q = propsGhi.at(-1)!
    for (const k of ['nodeVal', 'linkCurvature', 'nodeCanvasObjectMode', 'linkCanvasObjectMode', 'nodeLabel'])
      expect(q[k]).toBe(p[k])
  })
  it('chuyển động bình thường: đổi hover không gọi zoom', () => {
    const { p0, rerender } = renderCanvas()
    zoomGhi.length = 0
    rerender(<DoThiCanvas {...p0} trangThai={{ ...tt0, hoverId: 'a' }} />)
    expect(zoomGhi).toEqual([])
  })
  describe('lượt vẽ nhãn', () => {
    const nhieu = Array.from({ length: 50 }, (_, i) => ({ ...nut(`n${i}`), x: i * 40, y: 100 }))
    function ctxDem() {
      const fonts: string[] = []
      const do_: string[] = []
      let font = ''
      const ctx = {
        ...ctxGia(),
        measureText: vi.fn((t: string) => { do_.push(t); return { width: 30 } }),
      }
      Object.defineProperty(ctx, 'font', { get: () => font, set: (v: string) => { font = v; fonts.push(v) } })
      return { ctx, fonts, do_ }
    }
    it('lượt thứ hai không đo lại, ghi font tối đa 2 lần', () => {
      const { p } = renderCanvas({ duLieu: { ...duLieu, nodes: nhieu } })
      const post = fn<(c: unknown, s: number) => void>(p.onRenderFramePost)
      const a = ctxDem()
      post(a.ctx, 3)
      expect(a.do_.length).toBeGreaterThan(0)
      const b = ctxDem()
      post(b.ctx, 3)
      expect(b.ctx.measureText).not.toHaveBeenCalled()
      expect(b.fonts.length).toBeLessThanOrEqual(2)
    })
    it('node ngoài khung nhìn (quá lề) không bị đo', () => {
      const { p } = renderCanvas({ duLieu: { ...duLieu, nodes: nhieu } })
      const c = ctxDem()
      fn<(c: unknown, s: number) => void>(p.onRenderFramePost)(c.ctx, 3)
      // Viewport is x in [0, 800]; the margin is far below 1000.
      expect(c.do_).not.toContain('Trang n49')
      expect(c.do_).toContain('Trang n0')
      expect(c.do_).toContain('Trang n10')
    })
    // The viewport cull is an optimisation: a camera that is not ready must degrade to
    // drawing every candidate, not to drawing nothing or throwing inside the frame hook.
    describe('khung nhìn không xác định được', () => {
      afterEach(() => { screen2GraphCoords = s2gMacDinh })
      const doTatCa = () => {
        const { p } = renderCanvas({ duLieu: { ...duLieu, nodes: nhieu } })
        const c = ctxDem()
        expect(() => fn<(c: unknown, s: number) => void>(p.onRenderFramePost)(c.ctx, 3)).not.toThrow()
        return c.do_
      }
      it('screen2GraphCoords ném → vẽ mọi nhãn, kể cả node xa khung', () => {
        screen2GraphCoords = () => { throw new Error('camera chưa sẵn sàng') }
        expect(doTatCa()).toContain('Trang n49')
      })
      it.each([['NaN', Number.NaN], ['Infinity', Number.POSITIVE_INFINITY]])(
        'screen2GraphCoords trả %s → vẽ mọi nhãn, kể cả node xa khung', (_ten, v) => {
          screen2GraphCoords = () => ({ x: v, y: v })
          expect(doTatCa()).toContain('Trang n49')
        })
    })
    // Widths measured with the fallback face are wrong once the web font arrives.
    it('web font tải xong (document.fonts loadingdone) → đo lại, và vẽ lại khi giảm chuyển động', () => {
      const fonts = new EventTarget()
      Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
      try {
        const { p, unmount } = renderCanvas({ duLieu: { ...duLieu, nodes: nhieu }, giamChuyenDong: true })
        const post = fn<(c: unknown, s: number) => void>(p.onRenderFramePost)
        post(ctxDem().ctx, 3)
        const b = ctxDem()
        post(b.ctx, 3)
        expect(b.ctx.measureText).not.toHaveBeenCalled()
        zoomGhi.length = 0
        fonts.dispatchEvent(new Event('loadingdone'))
        expect(zoomGhi).toEqual([[2]])
        const c = ctxDem()
        post(c.ctx, 3)
        expect(c.ctx.measureText).toHaveBeenCalled()
        unmount()
        const d = ctxDem()
        post(d.ctx, 3)
        zoomGhi.length = 0
        fonts.dispatchEvent(new Event('loadingdone'))
        expect(zoomGhi).toEqual([])
      } finally {
        Reflect.deleteProperty(document, 'fonts')
      }
    })
    it('đổi cỡ chữ (zoom) → đo lại', () => {
      const { p } = renderCanvas({ duLieu: { ...duLieu, nodes: nhieu } })
      const post = fn<(c: unknown, s: number) => void>(p.onRenderFramePost)
      post(ctxDem().ctx, 3)
      const b = ctxDem()
      post(b.ctx, 4)
      expect(b.ctx.measureText).toHaveBeenCalled()
    })
  })
  it('nhãn: hub luôn có, node thường chỉ khi đủ zoom; font là chuỗi family thật', () => {
    const nodes = duLieu.nodes.map((n, i) => ({ ...n, x: i * 200, y: 0 }))
    const { p } = renderCanvas({ duLieu: { ...duLieu, nodes } })
    const post = fn<(c: unknown, s: number) => void>(p.onRenderFramePost)
    const xa = ctxGia()
    post(xa, 0.5)
    expect(xa.fillText.mock.calls.map((c) => c[0])).toEqual(['Trang a'])
    expect(xa.font).toContain(FONT)
    expect(xa.font).not.toContain('var(')
    const gan = ctxGia()
    post(gan, 3)
    expect(gan.fillText).toHaveBeenCalledTimes(4)
  })
})
