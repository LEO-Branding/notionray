import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { createRef, forwardRef, StrictMode } from 'react'
import type { ComponentProps } from 'react'

// The library and three are mocked: jsdom has no WebGL. As in DoThiCanvas.test the mock
// wraps forwardRef and assigns `ref`, otherwise ref-driven calls silently do nothing.
const propsGhi: Record<string, unknown>[] = []
const addPassGhi: unknown[] = []
const cameraGhi: unknown[][] = []
const zoomToFitGhi: number[][] = []
// Identity matrices: Vector3.project(camera) then returns the world position unchanged.
const camera = { position: { x: 0, y: 0, z: 300 }, matrixWorldInverse: new Matrix4(), projectionMatrix: new Matrix4(), layers: new Layers() }
const controls = { target: { x: 0, y: 0, z: 0 }, update: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
const removePassGhi: unknown[] = []
const forceContextLoss = vi.fn()
const renderer = { forceContextLoss, domElement: document.createElement('canvas'), toneMapping: 0, toneMappingExposure: 0 }
const thuTu: string[] = []
const scene: { background: unknown; updateMatrixWorld: () => void } = {
  background: null,
  updateMatrixWorld: () => { thuTu.push('matrix') },
}
const lightsGhi: unknown[][] = []
vi.mock('react-force-graph-3d', () => ({
  default: forwardRef((props: Record<string, unknown>, ref: unknown) => {
    propsGhi.push(props)
    if (ref !== null && typeof ref === 'object')
      (ref as { current: unknown }).current = {
        postProcessingComposer: () => ({
          addPass: (p: unknown) => { addPassGhi.push(p) },
          removePass: (p: unknown) => { removePassGhi.push(p) },
        }),
        renderer: () => renderer,
        lights: (l: unknown[]) => { lightsGhi.push(l) },
        scene: () => scene,
        controls: () => controls,
        cameraPosition: (...a: unknown[]) => { cameraGhi.push(a) },
        zoomToFit: (...a: number[]) => { zoomToFitGhi.push(a); thuTu.push('fit') },
        camera: () => camera,
      }
    return <div data-testid="force-graph-3d-mock" />
  }),
}))
vi.mock('three/examples/jsm/postprocessing/UnrealBloomPass.js', () => ({
  UnrealBloomPass: class {
    dispose = vi.fn()
    res: unknown
    s: number
    r: number
    t: number
    constructor(res: unknown, s: number, r: number, t: number) {
      this.res = res
      this.s = s
      this.r = r
      this.t = t
    }
  },
}))
vi.mock('three/examples/jsm/postprocessing/OutputPass.js', () => ({
  OutputPass: class {
    laOutput = true
    dispose = vi.fn()
  },
}))
// Must be a real Object3D, otherwise mesh.add() rejects it.
vi.mock('three-spritetext', async () => {
  const { Sprite } = await import('three')
  return {
    default: class extends Sprite {
      text: string
      textHeight: number
      constructor(text: string, textHeight: number) {
        super()
        this.text = text
        this.textHeight = textHeight
      }
    },
  }
})

import { Layers, Matrix4, NeutralToneMapping, type Color, type Sprite } from 'three'
import { AppStoreProvider, useAppState } from '../../store/AppStoreProvider'
import DoThiCanvas3D from './DoThiCanvas3D'
import RanhGioi3D from './RanhGioi3D'
import type { NodeDoThi } from './duLieuDoThi'
import { PADDING_FIT } from './hinhHocDoThi'
import { mauCanhMoTruocToneMapping } from './toneMapping3D'
import { NGUONG_BAM_DOI_MS, type DieuKhienCamera, type DuLieuDoThiHienThi } from './rendererDoThi'
import type { TrangThaiNhin } from './rendererDoThi'

const nut = (id: string, bac = 1): NodeDoThi => ({ id, ten: `Trang ${id}`, nhomIndex: null, bac, bacVao: 0, bacRa: 0, moCoi: false })
const duLieu: DuLieuDoThiHienThi = {
  nodes: [nut('a', 2), nut('b')],
  links: [{ source: 'a', target: 'b', loai: 'lienKet', cong: 0 }],
  kq: {
    cheDoCum: 'tuDong',
    cumCua: new Map([['a', 0], ['b', 0]]),
    cum: [{ index: 0, ten: 'A', mau: '#e6c34a', soTrang: 2, hubId: 'a' }],
    hubIds: new Set(['a']),
  },
}
const tt0: TrangThaiNhin = { hoverId: null, tapTrungId: null, cumCoLap: null }

type Props = ComponentProps<typeof DoThiCanvas3D>
function baseProps(): Props {
  return {
    duLieu, trangThai: tt0, fontChu: 'x', giamChuyenDong: false, width: 800, height: 600,
    onHover: vi.fn(), onBamNode: vi.fn(), onBamDoiNode: vi.fn(), onBamNen: vi.fn(),
  }
}
function renderCanvas(them: Partial<Props> = {}, dl: DuLieuDoThiHienThi = duLieu) {
  propsGhi.length = 0
  addPassGhi.length = 0
  cameraGhi.length = 0
  zoomToFitGhi.length = 0
  removePassGhi.length = 0
  lightsGhi.length = 0
  scene.background = null
  camera.position = { x: 0, y: 0, z: 300 }
  controls.target = { x: 0, y: 0, z: 0 }
  controls.update.mockClear()
  controls.addEventListener.mockClear()
  controls.removeEventListener.mockClear()
  renderer.toneMapping = 0
  renderer.toneMappingExposure = 0
  forceContextLoss.mockClear()
  const p0: Props = {
    duLieu: dl, trangThai: tt0, fontChu: 'x', giamChuyenDong: false, width: 800, height: 600,
    onHover: vi.fn(), onBamNode: vi.fn(), onBamDoiNode: vi.fn(), onBamNen: vi.fn(), ...them,
  }
  const dk = createRef<DieuKhienCamera>()
  const r = render(<DoThiCanvas3D ref={dk} {...p0} />)
  return { p: propsGhi.at(-1)!, p0, dk, ...r }
}
const fn = <T,>(x: unknown) => x as T

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('DoThiCanvas3D', () => {
  it('bloom được gắn đúng một lần qua các lần render lại', () => {
    const { rerender, p0 } = renderCanvas()
    rerender(<DoThiCanvas3D {...p0} trangThai={{ hoverId: 'a', tapTrungId: null, cumCoLap: null }} />)
    rerender(<DoThiCanvas3D {...p0} width={900} />)
    // Bloom, the label pass, then OutputPass for the sRGB conversion the composer skips (it also applies the renderer's tone mapping).
    expect(addPassGhi).toHaveLength(3)
    expect(addPassGhi[2]).toMatchObject({ laOutput: true })
    const bloom = addPassGhi[0] as { s: number; r: number; t: number }
    // three 0.186 bloom: the spec's 1.2 / 0.6 / 0.1 turned the background into a haze.
    expect(bloom.s).toBeLessThanOrEqual(0.8)
    expect(bloom.r).toBeLessThanOrEqual(0.2)
    // Above a lit sphere dimmed to α 0.18 (luminance ≲ 0.12).
    expect(bloom.t).toBeGreaterThan(0.12)
    // The clear colour is encoded wrongly inside the composer; the scene background is not.
    // Neutral tone mapping subtracts an offset near black, so the background is stored
    // pre-compensated: after the mapping it must read back as #0d0c0b.
    const mapeado = (scene.background as Color).clone()
    const m = Math.min(mapeado.r, mapeado.g, mapeado.b)
    const tru = m < 0.08 ? m - 6.25 * m * m : 0.04
    mapeado.setRGB(mapeado.r - tru, mapeado.g - tru, mapeado.b - tru)
    expect(mapeado.getHexString()).toBe('0d0c0b')
    expect(lightsGhi).toHaveLength(1)
  })
  it('không hiện gợi ý điều hướng tiếng Anh; màu hạt giữ danh tính qua các lần render', () => {
    const { p, rerender, p0 } = renderCanvas()
    expect(p.showNavInfo).toBe(false)
    rerender(<DoThiCanvas3D {...p0} trangThai={{ hoverId: 'a', tapTrungId: null, cumCoLap: null }} />)
    expect(propsGhi.at(-1)!.linkDirectionalParticleColor).toBe(p.linkDirectionalParticleColor)
  })
  it('graphData giữ danh tính khi hover đổi', () => {
    const { p, rerender, p0 } = renderCanvas()
    rerender(<DoThiCanvas3D {...p0} trangThai={{ hoverId: 'a', tapTrungId: 'b', cumCoLap: null }} />)
    expect(propsGhi.at(-1)!.graphData).toBe(p.graphData)
    expect(propsGhi.at(-1)!.graphData).toBe(duLieu)
    expect(p.backgroundColor).toBe('#0d0c0b')
  })
  it('bấm đôi trong 350ms → onBamDoiNode', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
    const { p, p0 } = renderCanvas()
    fn<(n: unknown) => void>(p.onNodeClick)(duLieu.nodes[0])
    vi.setSystemTime(1_000_000 + NGUONG_BAM_DOI_MS - 50)
    fn<(n: unknown) => void>(p.onNodeClick)(duLieu.nodes[0])
    expect(p0.onBamNode).toHaveBeenCalledTimes(1)
    expect(p0.onBamDoiNode).toHaveBeenCalledWith('a')
  })
  it('hover và bấm nền chuyển tiếp; bấm nền sát sau bấm node bị bỏ qua', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
    const { p, p0 } = renderCanvas()
    fn<(n: unknown) => void>(p.onNodeHover)(duLieu.nodes[1])
    fn<(n: unknown) => void>(p.onNodeHover)(null)
    expect(p0.onHover).toHaveBeenNthCalledWith(1, 'b')
    expect(p0.onHover).toHaveBeenNthCalledWith(2, null)
    fn<(n: unknown) => void>(p.onNodeClick)(duLieu.nodes[0])
    fn<() => void>(p.onBackgroundClick)()
    expect(p0.onBamNen).not.toHaveBeenCalled()
    vi.setSystemTime(1_000_000 + NGUONG_BAM_DOI_MS + 50)
    fn<() => void>(p.onBackgroundClick)()
    expect(p0.onBamNen).toHaveBeenCalledTimes(1)
  })
  it('giảm chuyển động: hạt 0, không tự xoay', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    const { p } = renderCanvas({ giamChuyenDong: true })
    expect(raf).not.toHaveBeenCalled()
    const link = { source: 'a', target: 'b', loai: 'lienKet', cong: 0 }
    expect(fn<(l: unknown) => number>(p.linkDirectionalParticles)(link)).toBe(0)
  })
  it('chuyển động bình thường: có lên lịch tự xoay', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    renderCanvas()
    expect(raf).toHaveBeenCalled()
  })
  it('bayToi gọi cameraPosition với thời gian 800 (0 khi giảm chuyển động)', () => {
    const n = { ...nut('a', 2), x: 10, y: 0, z: 0 }
    const dl = { ...duLieu, nodes: [n, nut('b')] }
    const { dk, p } = renderCanvas({}, dl)
    dk.current!.bayToi('a')
    // The engine is still settling: the fly-to waits for onEngineStop.
    expect(cameraGhi).toHaveLength(0)
    fn<() => void>(p.onEngineStop)()
    expect(cameraGhi.at(-1)![1]).toEqual({ x: 10, y: 0, z: 0 })
    expect(cameraGhi.at(-1)![2]).toBe(800)

    const giam = renderCanvas({ giamChuyenDong: true }, dl)
    giam.dk.current!.bayToi('a')
    fn<() => void>(giam.p.onEngineStop)()
    expect(cameraGhi.at(-1)![2]).toBe(0)
    giam.dk.current!.vuaKhung()
    expect(zoomToFitGhi.at(-1)).toEqual([0, PADDING_FIT])
  })
  // The refit at engine stop must not undo the user's own orbit/zoom after tick 60.
  it.each([
    ['pointerdown', (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['wheel', (el: Element) => el.dispatchEvent(new Event('wheel', { bubbles: true }))],
    ['phong', (_el: Element, dk: DieuKhienCamera) => dk.phong(1.5)],
  ])('người dùng di chuyển camera (%s) sau tick 60 → dừng máy không vừa khung lại', (_ten, hanhDong) => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 1 })
    const { p, dk, container } = renderCanvas({ giamChuyenDong: true })
    for (let i = 0; i < 60; i++) fn<() => void>(p.onEngineTick)()
    expect(zoomToFitGhi).toHaveLength(1)
    hanhDong(container.firstElementChild!.firstElementChild ?? container.firstElementChild!, dk.current!)
    fn<() => void>(p.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(1)
  })
  it('nodeLabel thoát HTML', () => {
    const { p } = renderCanvas()
    expect(fn<(n: unknown) => string>(p.nodeLabel)({ ...nut('x'), ten: '<b>x</b>' })).toBe('&lt;b&gt;x&lt;/b&gt;')
  })
  it('node là cầu MeshStandardMaterial trong suốt; hub có thêm nhãn sprite', () => {
    const { p } = renderCanvas()
    const mk = fn<(n: unknown) => { children: unknown[]; material?: { emissiveIntensity: number; transparent: boolean } }>(p.nodeThreeObject)
    const thuong = mk(duLieu.nodes[1])
    expect(thuong.material).toMatchObject({ transparent: true })
    expect(thuong.material!.emissiveIntensity).toBeGreaterThan(0)
    expect(thuong.children).toHaveLength(0)
    expect(mk(duLieu.nodes[0]).children).toHaveLength(1)
  })
  it('bloom thấy hào quang của cầu mờ: độ phát sáng đi theo độ mờ', () => {
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('z')] }
    const { p, rerender, p0 } = renderCanvas({ giamChuyenDong: true }, dl)
    const z = fn<(n: unknown) => { material: { opacity: number; emissiveIntensity: number } }>(p.nodeThreeObject)(nut('z'))
    expect(z.material.emissiveIntensity).toBeCloseTo(0.8)
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: 'a', tapTrungId: null, cumCoLap: null }} />)
    expect(z.material.opacity).toBe(0.18)
    expect(z.material.emissiveIntensity).toBeCloseTo(0.8 * 0.18)
  })
  it('giữa chừng mờ dần, độ phát sáng vẫn bằng PHAT_SANG * độ mờ', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('z')] }
    const { p, rerender, p0 } = renderCanvas({}, dl)
    const z = fn<(n: unknown) => { material: { opacity: number; emissiveIntensity: number } }>(p.nodeThreeObject)(nut('z'))
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: 'a', tapTrungId: null, cumCoLap: null }} />)
    now.mockReturnValue(1075)
    cbs.splice(0).forEach((cb) => cb(0))
    expect(z.material.opacity).toBeLessThan(1)
    expect(z.material.emissiveIntensity).toBeCloseTo(0.8 * z.material.opacity)
  })
  it('màu cạnh mờ dần cùng nhịp với node: đầu kỳ vẫn sáng, giữa chừng ở giữa, cuối kỳ là màu mờ', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('o')], links: [{ source: 'o', target: 'a', loai: 'lienKet' as const, cong: 0 }] }
    const { p, rerender, p0 } = renderCanvas({}, dl)
    const mk = fn<(n: unknown) => unknown>(p.nodeThreeObject)
    for (const n of dl.nodes) mk(n)
    const lien = { source: 'o', target: 'a', loai: 'lienKet', cong: 0 }
    const mau = () => fn<(l: unknown) => string>(propsGhi.at(-1)!.linkColor)(lien)
    const sang = mau()
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: 'b', tapTrungId: null, cumCoLap: null }} />)
    expect(mau()).toBe(sang)
    now.mockReturnValue(1075)
    act(() => { cbs.splice(0).forEach((cb) => cb(0)) })
    const giua = mau()
    expect([sang, mauCanhMoTruocToneMapping()]).not.toContain(giua)
    now.mockReturnValue(1400)
    act(() => { cbs.splice(0).forEach((cb) => cb(0)) })
    expect(mau()).toBe(mauCanhMoTruocToneMapping())
  })
  it('giảm chuyển động: màu cạnh đổi ngay, không có khung nào', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('o')], links: [{ source: 'o', target: 'a', loai: 'lienKet' as const, cong: 0 }] }
    const { p, rerender, p0 } = renderCanvas({ giamChuyenDong: true }, dl)
    for (const n of dl.nodes) fn<(n: unknown) => unknown>(p.nodeThreeObject)(n)
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: 'b', tapTrungId: null, cumCoLap: null }} />)
    expect(fn<(l: unknown) => string>(propsGhi.at(-1)!.linkColor)({ source: 'o', target: 'a', loai: 'lienKet', cong: 0 })).toBe(mauCanhMoTruocToneMapping())
    expect(raf).not.toHaveBeenCalled()
  })
  it('nhãn: hub mờ bậc cao không giành chỗ của hub đang sáng', () => {
    vi.useFakeTimers()
    const dl: DuLieuDoThiHienThi = {
      nodes: [nut('h1', 9), nut('h2', 2)],
      links: [],
      kq: {
        cheDoCum: 'tuDong',
        cumCua: new Map([['h1', 0], ['h2', 1]]),
        cum: [{ index: 0, ten: 'A', mau: '#e6c34a', soTrang: 1, hubId: 'h1' }, { index: 1, ten: 'B', mau: '#e8964a', soTrang: 1, hubId: 'h2' }],
        hubIds: new Set(['h1', 'h2']),
      },
    }
    const { p } = renderCanvas({ duLieu: dl, trangThai: { hoverId: null, tapTrungId: 'h2', cumCoLap: null } }, dl)
    const mk = fn<(n: unknown) => { children: Sprite[]; position: { set: (x: number, y: number, z: number) => void } }>(p.nodeThreeObject)
    const [m1, m2] = [mk(dl.nodes[0]), mk(dl.nodes[1])]
    for (const m of [m1, m2]) m.position.set(0, 0 - m.children[0].position.y, 0)
    act(() => { fn<() => void>(p.onEngineStop)() })
    act(() => { vi.advanceTimersByTime(150) })
    expect([m1.children[0].visible, m2.children[0].visible]).toEqual([false, true])
  })
  it('nhãn: không có hub nào thì lượt cập nhật không chạm camera', () => {
    vi.useFakeTimers()
    const cap = vi.fn()
    ;(camera as unknown as { updateMatrixWorld: () => void }).updateMatrixWorld = cap
    const { p } = renderCanvas()
    fn<(n: unknown) => unknown>(p.nodeThreeObject)(duLieu.nodes[1])
    act(() => { fn<() => void>(p.onEngineStop)() })
    act(() => { vi.advanceTimersByTime(150) })
    delete (camera as unknown as { updateMatrixWorld?: () => void }).updateMatrixWorld
    expect(cap).not.toHaveBeenCalled()
  })
  it('nhãn chọn lại khi hover đổi (không cần kéo camera)', () => {
    vi.useFakeTimers()
    const dl: DuLieuDoThiHienThi = {
      nodes: [nut('h1', 9), nut('h2', 2)],
      links: [],
      kq: {
        cheDoCum: 'tuDong',
        cumCua: new Map([['h1', 0], ['h2', 1]]),
        cum: [{ index: 0, ten: 'A', mau: '#e6c34a', soTrang: 1, hubId: 'h1' }, { index: 1, ten: 'B', mau: '#e8964a', soTrang: 1, hubId: 'h2' }],
        hubIds: new Set(['h1', 'h2']),
      },
    }
    const { p, rerender, p0 } = renderCanvas({ duLieu: dl, giamChuyenDong: true }, dl)
    const mk = fn<(n: unknown) => { children: Sprite[]; position: { set: (x: number, y: number, z: number) => void } }>(p.nodeThreeObject)
    const [m1, m2] = [mk(dl.nodes[0]), mk(dl.nodes[1])]
    for (const m of [m1, m2]) m.position.set(0, 0 - m.children[0].position.y, 0)
    act(() => { vi.advanceTimersByTime(150) })
    expect([m1.children[0].visible, m2.children[0].visible]).toEqual([true, false])
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: 'h2', tapTrungId: null, cumCoLap: null }} />)
    act(() => { vi.advanceTimersByTime(150) })
    expect([m1.children[0].visible, m2.children[0].visible]).toEqual([false, true])
  })
  it('màu cạnh: bỏ hover trong cô lập không nhảy — sàn mờ cố định theo mức mờ cao nhất', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('o')], links: [{ source: 'o', target: 'a', loai: 'lienKet' as const, cong: 0 }] }
    const { p, rerender, p0 } = renderCanvas({}, dl)
    const meshes = dl.nodes.map((n) => fn<(n: unknown) => { material: { opacity: number } }>(p.nodeThreeObject)(n))
    meshes[2].material.opacity = 0.18
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: null, tapTrungId: null, cumCoLap: 0 }} />)
    expect(fn<(l: unknown) => string>(propsGhi.at(-1)!.linkColor)({ source: 'o', target: 'a', loai: 'lienKet', cong: 0 })).toBe(mauCanhMoTruocToneMapping())
  })
  it('renderer dùng NeutralToneMapping, phơi sáng 1', () => {
    renderCanvas()
    expect(renderer.toneMapping).toBe(NeutralToneMapping)
    expect(renderer.toneMappingExposure).toBe(1)
  })
  describe('nhãn hub 3D', () => {
    const dl2: DuLieuDoThiHienThi = {
      nodes: [nut('h1', 5), nut('h2', 3)],
      links: [],
      kq: {
        cheDoCum: 'tuDong',
        cumCua: new Map([['h1', 0], ['h2', 1]]),
        cum: [{ index: 0, ten: 'A', mau: '#e6c34a', soTrang: 1, hubId: 'h1' }, { index: 1, ten: 'B', mau: '#e8964a', soTrang: 1, hubId: 'h2' }],
        hubIds: new Set(['h1', 'h2']),
      },
    }
    type Mesh3 = { children: Sprite[]; position: { set: (x: number, y: number, z: number) => void } }
    // The label hangs below its sphere: put the sprite itself at the given projected spot.
    const dat = (m: Mesh3, x: number, y: number) => m.position.set(x, y - m.children[0].position.y, 0)
    it('hai hub chiếu về cùng một chỗ → chỉ một nhãn hiện, hub bậc cao thắng; tách ra thì cả hai hiện', () => {
      vi.useFakeTimers()
      const { p } = renderCanvas({ duLieu: dl2 }, dl2)
      const mk = fn<(n: unknown) => Mesh3>(p.nodeThreeObject)
      const m1 = mk(dl2.nodes[0])
      const m2 = mk(dl2.nodes[1])
      for (const m of [m1, m2]) dat(m, 0, 0)
      act(() => { fn<() => void>(p.onEngineStop)() })
      act(() => { vi.advanceTimersByTime(150) })
      expect([m1.children[0].visible, m2.children[0].visible]).toEqual([true, false])
      dat(m2, 0.5, 0.5)
      const change = controls.addEventListener.mock.calls.find((c) => c[0] === 'change')![1] as () => void
      act(() => { change() })
      act(() => { vi.advanceTimersByTime(150) })
      expect([m1.children[0].visible, m2.children[0].visible]).toEqual([true, true])
    })
    it('nhãn lọt ra ngoài khung bị ẩn; unmount gỡ listener', () => {
      vi.useFakeTimers()
      const { p, unmount } = renderCanvas({ duLieu: dl2 }, dl2)
      const m1 = fn<(n: unknown) => Mesh3>(p.nodeThreeObject)(dl2.nodes[0])
      dat(m1, 5, 0)
      act(() => { fn<() => void>(p.onEngineStop)() })
      act(() => { vi.advanceTimersByTime(150) })
      expect(m1.children[0].visible).toBe(false)
      const change = controls.addEventListener.mock.calls.find((c) => c[0] === 'change')![1]
      unmount()
      expect(controls.removeEventListener).toHaveBeenCalledWith('change', change)
    })
  })
  it('hai node cùng bậc dùng chung hình cầu, kq mới vẫn tái dùng; khác bậc thì khác hình', () => {
    const { p, rerender, p0 } = renderCanvas()
    const mk = fn<(n: unknown) => { geometry: unknown }>(p.nodeThreeObject)
    expect(mk(nut('x')).geometry).toBe(mk(nut('y')).geometry)
    expect(mk(nut('x', 5)).geometry).not.toBe(mk(nut('y')).geometry)
    const truoc = mk(nut('x')).geometry
    const kq2 = { ...duLieu.kq, cum: [{ ...duLieu.kq.cum[0], mau: '#4aa3e8' }] }
    rerender(<DoThiCanvas3D {...p0} duLieu={{ ...duLieu, kq: kq2 }} />)
    const mk2 = fn<(n: unknown) => { geometry: unknown }>(propsGhi.at(-1)!.nodeThreeObject)
    expect(mk2).not.toBe(mk)
    expect(mk2(nut('z')).geometry).toBe(truoc)
  })
  it('hover giữ danh tính nodeThreeObject và chỉ đổi độ mờ vật liệu', () => {
    const { p, rerender, p0 } = renderCanvas()
    const mk = fn<(n: unknown) => { material: { opacity: number } }>(p.nodeThreeObject)
    const z = mk(nut('z'))
    const a = mk(duLieu.nodes[0])
    expect(z.material.opacity).toBe(1)
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('z')] }
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} giamChuyenDong trangThai={{ hoverId: 'a', tapTrungId: null, cumCoLap: null }} />)
    expect(propsGhi.at(-1)!.nodeThreeObject).toBe(p.nodeThreeObject)
    // 'z' is not adjacent to the hovered node: dimmed. The hovered node stays opaque.
    expect(z.material.opacity).toBeLessThan(1)
    expect(a.material.opacity).toBe(1)
  })
  describe('mờ dần khi hover', () => {
    const hoverA: TrangThaiNhin = { hoverId: 'a', tapTrungId: null, cumCoLap: null }
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('z')] }
    const chayKhung = (cbs: FrameRequestCallback[]) => cbs.splice(0).forEach((cb) => cb(0))
    it('độ mờ vật liệu đi từ 1 về 0.18 trong 150 ms bằng rAF, dừng khi tới đích', () => {
      const cbs: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
      const { p, rerender, p0 } = renderCanvas({}, dl)
      const z = fn<(n: unknown) => { material: { opacity: number } }>(p.nodeThreeObject)(nut('z'))
      rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={hoverA} />)
      expect(z.material.opacity).toBe(1)
      now.mockReturnValue(1075)
      chayKhung(cbs)
      expect(z.material.opacity).toBeGreaterThan(0.18)
      expect(z.material.opacity).toBeLessThan(1)
      now.mockReturnValue(1150)
      chayKhung(cbs)
      expect(z.material.opacity).toBe(0.18)
      // Only the orbit loop is left: the fade must not re-arm itself.
      now.mockReturnValue(1200)
      chayKhung(cbs)
      now.mockReturnValue(1300)
      z.material.opacity = 0.5
      chayKhung(cbs)
      expect(z.material.opacity).toBe(0.5)
    })
    it('giảm chuyển động: đích ngay, không lên lịch rAF', () => {
      const raf = vi.spyOn(window, 'requestAnimationFrame')
      const { p, rerender, p0 } = renderCanvas({ giamChuyenDong: true }, dl)
      const z = fn<(n: unknown) => { material: { opacity: number } }>(p.nodeThreeObject)(nut('z'))
      rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={hoverA} />)
      expect(z.material.opacity).toBe(0.18)
      expect(raf).not.toHaveBeenCalled()
    })
    it('unmount giữa chừng huỷ rAF của lần mờ', () => {
      // Distinct ids: a constant id would let the orbit loop's own cleanup satisfy the assertion.
      let id = 100
      const ids: number[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => {
        ids.push(++id)
        return id
      })
      const cancel = vi.spyOn(window, 'cancelAnimationFrame')
      const { p, rerender, p0, unmount } = renderCanvas({}, dl)
      // The fade only animates materials that exist.
      fn<(n: unknown) => unknown>(p.nodeThreeObject)(nut('z'))
      const antes = ids.length
      rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={hoverA} />)
      const idCuaMo = ids.slice(antes)
      expect(idCuaMo).toHaveLength(1)
      cancel.mockClear()
      unmount()
      expect(cancel).toHaveBeenCalledWith(idCuaMo[0])
    })
  })
  it('kq mới đổi danh tính nodeThreeObject và màu cầu', () => {
    const { p, rerender, p0 } = renderCanvas()
    const kq2 = { ...duLieu.kq, cum: [{ ...duLieu.kq.cum[0], mau: '#4aa3e8' }] }
    rerender(<DoThiCanvas3D {...p0} duLieu={{ ...duLieu, kq: kq2 }} />)
    const p2 = propsGhi.at(-1)!
    expect(p2.nodeThreeObject).not.toBe(p.nodeThreeObject)
    const mau = fn<(n: unknown) => { material: { color: { getHexString(): string } } }>(p2.nodeThreeObject)(duLieu.nodes[1]).material.color.getHexString()
    expect(mau).toBe('4aa3e8')
  })
  it('idTamHien: mồ côi tạm hiện rồi bỏ → tập id không đổi, không vừa khung lại', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const { p, p0, dk, rerender } = renderCanvas({}, { ...duLieu, nodes: [...duLieu.nodes, nut('z')], idTamHien: 'z' })
    fn<() => void>(p.onEngineStop)()
    cbs.pop()!(0)
    expect(zoomToFitGhi).toHaveLength(1)
    rerender(<DoThiCanvas3D ref={dk} {...p0} duLieu={{ ...duLieu, idTamHien: null }} />)
    fn<() => void>(propsGhi.at(-1)!.onEngineStop)()
    if (cbs.length > 0) cbs.pop()!(0)
    expect(zoomToFitGhi).toHaveLength(1)
  })
  it('tự xoay quay camera quanh target, không gọi cameraPosition, bỏ qua khi đang tween', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const now = vi.spyOn(performance, 'now').mockReturnValue(0)
    const { p } = renderCanvas()
    // The opening fit starts a 600 ms tween: a frame inside it must not move the camera.
    fn<() => void>(p.onEngineStop)()
    cbs.pop()!(0)
    expect(zoomToFitGhi).toHaveLength(1)
    now.mockReturnValue(100)
    cbs.shift()!(100)
    expect(camera.position).toEqual({ x: 0, y: 0, z: 300 })
    now.mockReturnValue(1000)
    cbs.shift()!(1000)
    expect(camera.position.x).not.toBe(0)
    expect(Math.hypot(camera.position.x, camera.position.z)).toBeCloseTo(300)
    expect(controls.update).toHaveBeenCalled()
    expect(cameraGhi).toHaveLength(0)
  })
  it('pointerdown trên khung dừng tự xoay', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const { container } = renderCanvas()
    container.firstElementChild!.dispatchEvent(new Event('pointerdown'))
    const n = cbs.length
    cbs.shift()!(5000)
    expect(cbs.length).toBe(n - 1)
    expect(camera.position).toEqual({ x: 0, y: 0, z: 300 })
  })
  it('lăn chuột trên khung dừng tự xoay', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const { container } = renderCanvas()
    container.firstElementChild!.dispatchEvent(new Event('wheel'))
    const n = cbs.length
    cbs.shift()!(5000)
    expect(cbs.length).toBe(n - 1)
    expect(camera.position).toEqual({ x: 0, y: 0, z: 300 })
  })
  it.each(['bayToi', 'phong', 'vuaKhung'] as const)('%s dừng tự xoay vĩnh viễn', (cach) => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const now = vi.spyOn(performance, 'now').mockReturnValue(0)
    const a = { ...nut('a', 2), x: 10, y: 0, z: 0 }
    const { dk, p } = renderCanvas({}, { ...duLieu, nodes: [a, nut('b')] })
    fn<() => void>(p.onEngineStop)()
    cbs.pop()!(0)
    if (cach === 'bayToi') dk.current!.bayToi('a')
    else if (cach === 'phong') dk.current!.phong(2)
    else dk.current!.vuaKhung()
    // Long after every tween: a still-running orbit would rotate the camera here.
    now.mockReturnValue(100_000)
    camera.position = { x: 0, y: 0, z: 300 }
    const xoay = cbs.shift()!
    const n = cbs.length
    xoay(100_000)
    expect(camera.position).toEqual({ x: 0, y: 0, z: 300 })
    expect(cbs.length).toBe(n)
  })
  it('đổi giamChuyenDong sang true huỷ rAF xoay và gỡ listener pointerdown', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(7)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame')
    const { container, rerender, p0 } = renderCanvas()
    const khung = container.firstElementChild as HTMLElement
    const rm = vi.spyOn(khung, 'removeEventListener')
    rerender(<DoThiCanvas3D {...p0} giamChuyenDong />)
    expect(cancel).toHaveBeenCalledWith(7)
    expect(rm).toHaveBeenCalledWith('pointerdown', expect.any(Function), { capture: true })
  })
  it('phong kéo camera về phía target, không về gốc toạ độ', () => {
    controls.target = { x: 100, y: 0, z: 0 }
    camera.position = { x: 100, y: 0, z: 300 }
    const { dk } = renderCanvas()
    controls.target = { x: 100, y: 0, z: 0 }
    camera.position = { x: 100, y: 0, z: 300 }
    dk.current!.phong(2)
    expect(cameraGhi.at(-1)).toEqual([{ x: 100, y: 0, z: 150 }, { x: 100, y: 0, z: 0 }, 200])
    const giam = renderCanvas({ giamChuyenDong: true })
    controls.target = { x: 100, y: 0, z: 0 }
    camera.position = { x: 100, y: 0, z: 300 }
    giam.dk.current!.phong(2)
    expect(cameraGhi.at(-1)![2]).toBe(0)
  })
  it('bayToi lùi xa theo độ toả của hàng xóm, tiến vào theo hướng nhìn hiện tại', () => {
    const a = { ...nut('a', 2), x: 10, y: 0, z: 0 }
    const b = { ...nut('b'), x: 10, y: 200, z: 0 }
    const { dk, p } = renderCanvas({}, { ...duLieu, nodes: [a, b] })
    fn<() => void>(p.onEngineStop)()
    camera.position = { x: 10, y: 0, z: -300 }
    dk.current!.bayToi('a')
    const [pos] = cameraGhi.at(-1)! as [{ x: number; y: number; z: number }]
    // From the camera's side (behind, -z), not along origin→node (+x), and far enough to
    // hold the neighbour 200 units away rather than the fixed 120 that landed inside clusters.
    expect(pos.x).toBeCloseTo(10)
    expect(pos.y).toBeCloseTo(0)
    expect(pos.z).toBeLessThan(-2 * 200)
    expect(pos.z).toBeGreaterThan(-3 * 220)
  })
  it('bayToi không có hàng xóm có toạ độ → khoảng tối thiểu 120', () => {
    const a = { ...nut('a', 2), x: 10, y: 0, z: 0 }
    const { dk, p } = renderCanvas({}, { ...duLieu, nodes: [a, nut('b')] })
    camera.position = { x: 10, y: 0, z: 300 }
    dk.current!.bayToi('a')
    fn<() => void>(p.onEngineStop)()
    expect(cameraGhi.at(-1)![0]).toEqual({ x: 10, y: 0, z: 120 })
  })
  it('bayToi tới node ở gốc toạ độ, camera phía +z → lùi 120 theo hướng nhìn', () => {
    const n = { ...nut('a', 2), x: 0, y: 0, z: 0 }
    const { dk, p } = renderCanvas({}, { ...duLieu, nodes: [n, nut('b')] })
    dk.current!.bayToi('a')
    fn<() => void>(p.onEngineStop)()
    expect(cameraGhi.at(-1)![0]).toEqual({ x: 0, y: 0, z: 120 })
  })
  it('bayToi khi camera nằm đúng trên node → lùi 120 theo +z', () => {
    const n = { ...nut('a', 2), x: 10, y: 0, z: 0 }
    const { dk, p } = renderCanvas({}, { ...duLieu, nodes: [n, nut('b')] })
    fn<() => void>(p.onEngineStop)()
    camera.position = { x: 10, y: 0, z: 0 }
    dk.current!.bayToi('a')
    expect(cameraGhi.at(-1)![0]).toEqual({ x: 10, y: 0, z: 120 })
  })
  it('toạ độ NaN/Infinity → không bay, chờ tới khi node có toạ độ thật', () => {
    const n: NodeDoThi & { x?: number; y?: number; z?: number } = { ...nut('a', 2), x: 10, y: NaN, z: 0 }
    const { dk, p } = renderCanvas({}, { ...duLieu, nodes: [n, nut('b')] })
    fn<() => void>(p.onEngineStop)()
    zoomToFitGhi.length = 0
    dk.current!.bayToi('a')
    n.y = 0
    n.z = Infinity
    fn<() => void>(p.onEngineTick)()
    expect(cameraGhi).toHaveLength(0)
    n.z = 0
    fn<() => void>(p.onEngineTick)()
    expect(cameraGhi).toHaveLength(1)
    expect(cameraGhi[0][1]).toEqual({ x: 10, y: 0, z: 0 })
  })
  it('màu cạnh theo node nguồn: cụm → màu cụm, ngoài cụm không mồ côi → trung tính', () => {
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('o')] }
    const { p } = renderCanvas({}, dl)
    const mau = fn<(l: unknown) => string>(p.linkColor)
    expect(mau({ source: 'a', target: 'b', loai: 'lienKet', cong: 0 })).toBe('#e6c34a')
    expect(mau({ source: 'o', target: 'a', loai: 'chaCon', cong: 0 })).toBe('#8a8478')
  })
  it('màu cạnh: đầu mờ → màu mồ côi; đầu là object {id} vẫn ra màu cụm', () => {
    const { p, rerender, p0 } = renderCanvas()
    rerender(<DoThiCanvas3D {...p0} trangThai={{ hoverId: null, tapTrungId: 'b', cumCoLap: null }} />)
    const mau = fn<(l: unknown) => string>(propsGhi.at(-1)!.linkColor)
    expect(mau({ source: 'a', target: 'b', loai: 'lienKet', cong: 0 })).toBe('#e6c34a')
    const dl = { ...duLieu, nodes: [...duLieu.nodes, nut('o')] }
    rerender(<DoThiCanvas3D {...p0} duLieu={dl} trangThai={{ hoverId: null, tapTrungId: 'b', cumCoLap: null }} />)
    expect(fn<(l: unknown) => string>(propsGhi.at(-1)!.linkColor)({ source: 'o', target: 'b', loai: 'lienKet', cong: 0 })).toBe(mauCanhMoTruocToneMapping())
    expect(fn<(l: unknown) => string>(p.linkColor)({ source: { id: 'a' }, target: { id: 'b' }, loai: 'lienKet', cong: 0 })).toBe('#e6c34a')
  })
  it('hạt theo tâm hover/tập trung', () => {
    const { p, rerender, p0 } = renderCanvas()
    const link = { source: 'a', target: 'b', loai: 'lienKet', cong: 0 }
    expect(fn<(l: unknown) => number>(p.linkDirectionalParticles)(link)).toBe(0)
    rerender(<DoThiCanvas3D {...p0} trangThai={{ hoverId: 'b', tapTrungId: null, cumCoLap: null }} />)
    expect(fn<(l: unknown) => number>(propsGhi.at(-1)!.linkDirectionalParticles)(link)).toBe(3)
  })
  it('unmount: gỡ bloom + pass nhãn + output pass, huỷ rAF, gỡ listener, thả context WebGL', () => {
    vi.useFakeTimers()
    const cancel = vi.spyOn(window, 'cancelAnimationFrame')
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(7)
    const { unmount, container } = renderCanvas()
    const khung = container.firstElementChild as HTMLElement
    const rm = vi.spyOn(khung, 'removeEventListener')
    const passes = addPassGhi as { dispose: () => void }[]
    // The label pass is a real three Pass, the other two are mocks with vi.fn dispose.
    const huy = passes.map((pass) => (vi.isMockFunction(pass.dispose) ? pass.dispose : vi.spyOn(pass, 'dispose')))
    unmount()
    expect(removePassGhi).toEqual(passes)
    for (const d of huy) expect(d).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith(7)
    expect(rm).toHaveBeenCalledWith('pointerdown', expect.any(Function), { capture: true })
    expect(forceContextLoss).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(forceContextLoss).toHaveBeenCalledTimes(1)
  })
  it('StrictMode: mount mô phỏng không giết context của lần mount thật', () => {
    vi.useFakeTimers()
    forceContextLoss.mockClear()
    render(<StrictMode><DoThiCanvas3D {...baseProps()} /></StrictMode>)
    // Not runAllTimers: the fake rAF re-arms the orbit loop forever.
    vi.advanceTimersByTime(5)
    expect(forceContextLoss).not.toHaveBeenCalled()
  })
  describe('mất context WebGL', () => {
    function Toast() {
      return <ul>{useAppState().toasts.map((t) => <li key={t.id}>{t.message}</li>)}</ul>
    }
    const trongRanh = (veHai2D: () => void, strict = false) => {
      const cay = (
        <AppStoreProvider>
          <RanhGioi3D veHai2D={veHai2D}>
            <DoThiCanvas3D {...baseProps()} />
          </RanhGioi3D>
          <Toast />
        </AppStoreProvider>
      )
      return render(strict ? <StrictMode>{cay}</StrictMode> : cay)
    }
    const matContext = () => act(() => { renderer.domElement.dispatchEvent(new Event('webglcontextlost')) })

    it.each([false, true])('webglcontextlost → veHai2D một lần, toast một lần (StrictMode %s)', (strict) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const veHai2D = vi.fn()
      const { container } = trongRanh(veHai2D, strict)
      expect(veHai2D).not.toHaveBeenCalled()
      matContext()
      expect(veHai2D).toHaveBeenCalledTimes(1)
      expect(container.querySelectorAll('li')).toHaveLength(1)
      expect(container.querySelector('li')).toHaveTextContent('Không tải được chế độ 3D, đã quay về 2D')
    })
    it('unmount gỡ listener; forceContextLoss không gọi veHai2D', () => {
      vi.useFakeTimers()
      forceContextLoss.mockClear()
      const veHai2D = vi.fn()
      const { unmount } = trongRanh(veHai2D)
      const go = vi.spyOn(renderer.domElement, 'removeEventListener')
      unmount()
      expect(go).toHaveBeenCalledWith('webglcontextlost', expect.any(Function))
      // What forceContextLoss does for real: the browser fires the event on the canvas.
      forceContextLoss.mockImplementation(() => { renderer.domElement.dispatchEvent(new Event('webglcontextlost')) })
      vi.runAllTimers()
      expect(forceContextLoss).toHaveBeenCalledTimes(1)
      expect(veHai2D).not.toHaveBeenCalled()
      forceContextLoss.mockReset()
    })
  })
  it('vừa khung sau khi engine dừng chạy ở frame kế tiếp (mesh đã nhận toạ độ), huỷ khi unmount', () => {
    const cbs: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => cbs.push(cb))
    const cancel = vi.spyOn(window, 'cancelAnimationFrame')
    // Reduced motion: every tick is warmup, so onEngineStop arrives with meshes still at the origin.
    const { p, unmount } = renderCanvas({ giamChuyenDong: true })
    fn<() => void>(p.onEngineStop)()
    expect(zoomToFitGhi).toHaveLength(0)
    expect(cbs).toHaveLength(1)
    thuTu.length = 0
    cbs[0](16)
    expect(zoomToFitGhi).toEqual([[0, PADDING_FIT]])
    // The library may copy positions outside its render, so world matrices are refreshed
    // right before the fit measures them.
    expect(thuTu).toEqual(['matrix', 'fit'])
    unmount()

    const lai = renderCanvas({ giamChuyenDong: true })
    fn<() => void>(lai.p.onEngineStop)()
    const id = cbs.length
    lai.unmount()
    expect(cancel).toHaveBeenCalledWith(id)
  })
  it('nhãn hub có cỡ cố định trên màn hình, đặt dưới cầu, cập nhật khi đổi chiều cao', () => {
    const { p, rerender, p0 } = renderCanvas()
    const hub = fn<(n: unknown) => { children: Sprite[] }>(p.nodeThreeObject)(duLieu.nodes[0])
    const nhan = hub.children[0] as Sprite & { textHeight: number; fontFace: string; fontWeight: string }
    expect(nhan.fontFace).toBe('x')
    // Regular weight and a thin outline: over the glowing clusters a bold face with a
    // thick outline read as a smudge.
    expect(nhan.fontWeight).toBe('400')
    expect((nhan as unknown as { strokeWidth: number }).strokeWidth).toBeLessThanOrEqual(1)
    expect(nhan.material.sizeAttenuation).toBe(false)
    expect(nhan.center.y).toBe(1)
    const cao600 = nhan.textHeight
    // ~13 px tall on a 600 px canvas: textHeight is a fraction of the view height.
    expect(cao600).toBeGreaterThan(0)
    expect(cao600).toBeLessThan(0.1)
    rerender(<DoThiCanvas3D {...p0} height={300} />)
    expect(nhan.textHeight).toBeCloseTo(cao600 * 2)
  })
  it('nhãn hub không qua bloom: lớp riêng, vẽ bằng pass sau bloom và trước OutputPass', () => {
    const { p } = renderCanvas()
    const hub = fn<(n: unknown) => { children: Sprite[] }>(p.nodeThreeObject)(duLieu.nodes[0])
    const nhan = hub.children[0]!
    // The main render pass (camera on layer 0) must skip the label, or bloom haloes the text.
    expect(nhan.layers.test(new Layers())).toBe(false)
    // Drawn over the bloomed image, whose depth no longer matches the spheres.
    expect(nhan.material.depthTest).toBe(false)
    const pass = addPassGhi[1] as {
      needsSwap: boolean
      render: (r: unknown, w: unknown, read: unknown) => void
    }
    expect(pass.needsSwap).toBe(false)
    const nen = scene.background
    const luc: { lop: number; nen: unknown; autoClear: boolean; dich: unknown }[] = []
    const r = {
      autoClear: true,
      dich: null as unknown,
      setRenderTarget(t: unknown) { this.dich = t },
      render() { luc.push({ lop: camera.layers.mask, nen: scene.background, autoClear: this.autoClear, dich: this.dich }) },
    }
    const read = { la: 'read' }
    pass.render(r, null, read)
    // Only the label layer, over the bloomed buffer: no clear, no background repaint.
    expect(luc).toEqual([{ lop: nhan.layers.mask, nen: null, autoClear: false, dich: read }])
    expect(camera.layers.mask).toBe(new Layers().mask)
    expect(scene.background).toBe(nen)
    expect(r.autoClear).toBe(true)
  })
})
