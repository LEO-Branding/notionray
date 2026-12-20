import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import ForceGraph3D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-3d'
import { AmbientLight, Color, DirectionalLight, Mesh, MeshStandardMaterial, NeutralToneMapping, SphereGeometry, Vector2, Vector3, type Camera, type Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import SpriteText from 'three-spritetext'
import { MAU_HAT, MAU_NHAN, MAU_TRUNG_TINH } from './bangMauDoThi'
import { mauCuaNode } from './cumDoThi'
import { idCuaDau, keCanCua, thoatHtml, type LinkDoThi, type NodeDoThi } from './duLieuDoThi'
import { soHatCanh, useBamNode, useChoBay } from './hanhViRenderer'
import { duChoVuaKhung, PADDING_FIT } from './hinhHocDoThi'
import { THOI_GIAN_BAY_MS, THOI_GIAN_MO_DAU_MS, type DieuKhienCamera, type RendererDoThiProps } from './rendererDoThi'
import { mauCanhMoTruocToneMapping, NEN, nenTruocToneMapping, OPACITY_CANH, tronMau } from './toneMapping3D'
import { ALPHA_MO, alphaNode, chonNhan3D, tapSang, THOI_GIAN_MO_MS, type UngVienNhan } from './veDoThi'

// The only importer of react-force-graph-3d, three, three-spritetext and the bloom pass;
// loaded through React.lazy so none of it reaches the eager bundle.
//
// Size (gzip): aliasing `three/webgpu` to stubWebGPU.ts takes the chunk alone from
// 354.538 B to 186.740 B (three-render-objects imports WebGPURenderer statically;
// `useWebGPU` is unreachable here), and the closure with its static imports from
// 644.908 B to 476.533 B.

type Node = NodeObject<NodeDoThi>
type Link = LinkObject<NodeDoThi, LinkDoThi>
interface Toa { x: number; y: number; z: number }
interface DieuKhienQuay { target?: Toa; update?: () => void }
interface CameraPhoiCanh { position: Toa; fov?: number }
interface VatLieuNode { node: MeshStandardMaterial; bac: number; nhan?: SpriteText }

// Same rule as 2D: cooldownTicks is when the layout engine freezes, so reduced motion
// moves every tick to warmupTicks instead of cutting them.
const TICK_TONG = 200
const TOC_DO_XOAY = 0.1
const THOI_GIAN_PHONG_MS = 200
const TOC_DO_HAT = 0.006
const BE_RONG_HAT = 1.2
const mauHat = () => MAU_HAT

// The values 1.2 / 0.6 / 0.1 haze the whole background and clip clusters to white with
// this UnrealBloomPass; these keep the background at #0d0c0b and every hue distinct.
const BLOOM_CUONG_DO = 0.6
// Radius weights the coarsest blur levels; above 0 they lift the background off #0d0c0b.
const BLOOM_BAN_KINH = 0
// Bloom thresholds on luminance: a high one lets only yellow glow, while the mockup gives
// every cluster hue its halo (a threshold that cut dimmed spheres would also kill the halo
// of the darker hues). Dimmed spheres lose theirs through emissive, which tracks opacity.
const BLOOM_NGUONG = 0.15
// The library's lights (ambient 0.8, directional 0.6, times π) plus emissive pushed every
// cluster colour past 1.0 before bloom. Emissive carries the colour; lights only shade.
const ANH_SANG_NEN = 0.3 * Math.PI
const ANH_SANG_HUONG = 0.5 * Math.PI
// Scaled by the sphere's opacity, so a dimmed sphere falls below the bloom threshold.
const PHAT_SANG = 0.8

// Labels keep a fixed on-screen size: in world units they are unreadably small once the
// camera frames the whole graph.
const CHU_NHAN_PX = 13
// Outline in the background tone: hub labels sit on top of their own dense cluster. Kept
// thin (about 0.65 px outside the glyph at CHU_NHAN_PX): a thicker one read as a smudge.
const VIEN_NHAN = 1
// three's PerspectiveCamera default, which three-render-objects keeps.
const FOV_MAC_DINH = 50

// Hub labels live on this layer only, so the library's render pass (camera on layer 0)
// skips them and PassNhan draws them after bloom: near-white text is far above the bloom
// threshold, and inside the bloomed image its halo made the labels unreadable.
const LOP_NHAN = 1

class PassNhan extends Pass {
  private readonly canh: Scene
  private readonly mayQuay: Camera

  constructor(canh: Scene, mayQuay: Camera) {
    super()
    this.canh = canh
    this.mayQuay = mayQuay
    // Draws over the bloomed image in place; OutputPass then tone-maps labels like before.
    this.needsSwap = false
  }

  render(renderer: WebGLRenderer, _ghi: WebGLRenderTarget, doc: WebGLRenderTarget) {
    const { canh, mayQuay } = this
    const lop = mayQuay.layers.mask
    const nen = canh.background
    const tuXoa = renderer.autoClear
    mayQuay.layers.set(LOP_NHAN)
    // A scene background is repainted even without autoClear and would cover the image.
    canh.background = null
    renderer.autoClear = false
    renderer.setRenderTarget(this.renderToScreen ? null : doc)
    try {
      renderer.render(canh, mayQuay)
    } finally {
      mayQuay.layers.mask = lop
      canh.background = nen
      renderer.autoClear = tuXoa
    }
  }
}
// The fly-to stands back this many times the neighbourhood radius, never closer than the
// minimum: a fixed distance can put the camera inside a dense cluster.
const HE_SO_KHOANG_BAY = 2.5
const KHOANG_BAY_TOI_THIEU = 120
// Label visibility is recomputed at most this often while the camera or layout moves.
const NHIP_NHAN_MS = 100
// A dimmed hub never outranks a brighter one, whatever its degree: opacity decides first,
// degree breaks ties. Larger than any page degree.
const UU_TIEN_SANG = 1e9
const MAU_CANH_MO = mauCanhMoTruocToneMapping()
// Steps of the link colour fade.
const SO_BUOC_MAU = 8

// A non-finite coordinate would hand the camera NaN and leave the view blank for good.
const coToaDo = (n: Node): n is Node & Toa => Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z)

function banKinh3D(bac: number): number {
  return 2 + Math.cbrt(1 + bac) * 1.6
}

// With sizeAttenuation off a sprite's scale is a fraction of the view height times
// 2·tan(fov/2), whatever its distance.
function caoNhan(fov: number, chieuCao: number): number {
  return (CHU_NHAN_PX * 2 * Math.tan((fov * Math.PI) / 360)) / Math.max(chieuCao, 1)
}

const DoThiCanvas3D = forwardRef<DieuKhienCamera, RendererDoThiProps>(function DoThiCanvas3D(props, dk) {
  const { duLieu, trangThai, fontChu, giamChuyenDong, width, height, onHover, onBamNode, onBamDoiNode, onBamNen } = props
  const fg = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined)
  const khung = useRef<HTMLDivElement>(null)
  const daGanBloom = useRef(false)
  const hinhCau = useRef(new Map<number, SphereGeometry>())
  const dangGan = useRef(true)
  // Set by the context-loss listener; thrown at the end of render so RanhGioi3D falls back to 2D.
  const [matContext, setMatContext] = useState(false)
  // Orbit stops for good on the first user input or programmatic camera move.
  const dungXoay = useRef(false)
  // Orbit frames are skipped while a camera tween runs: rotating the camera under the
  // library's tween would fight it and snap the opening fit.
  const tweenDen = useRef(0)
  const batDauTween = useCallback((ms: number) => {
    tweenDen.current = performance.now() + ms
  }, [])

  const keCan = useMemo(() => keCanCua(duLieu.links), [duLieu.links])
  const nodeTheoId = useMemo(() => new Map(duLieu.nodes.map((n) => [n.id, n])), [duLieu.nodes])
  const sang = useMemo(() => tapSang(trangThai, keCan, duLieu.kq), [trangThai, keCan, duLieu.kq])

  const cur = useRef({ duLieu, trangThai, giamChuyenDong, sang, keCan, nodeTheoId, width, height, fontChu })
  cur.current = { duLieu, trangThai, giamChuyenDong, sang, keCan, nodeTheoId, width, height, fontChu }
  const fovCamera = () => (fg.current?.camera() as CameraPhoiCanh | undefined)?.fov ?? FOV_MAC_DINH

  // Materials by node id: hover/focus/isolate only change their opacity, never graphData,
  // and nodeThreeObject keeps a stable identity so the library does not rebuild meshes.
  // A new cluster result (colours, hubs) changes that identity, the library then disposes
  // and rebuilds every mesh, and the map restarts with it.
  const kq = duLieu.kq
  // kq is a deliberate reset key, not a value the factory reads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const vatLieu = useMemo(() => new Map<string, VatLieuNode>(), [kq])

  const nodeThreeObject = useCallback(
    (n: Node) => {
      const { trangThai: tt, sang: s, height: h, fontChu: font } = cur.current
      const mau = mauCuaNode(kq, n)
      const vl = new MeshStandardMaterial({ color: mau, emissive: mau, emissiveIntensity: PHAT_SANG * alphaNode(n.id, s, tt), transparent: true, opacity: alphaNode(n.id, s, tt) })
      const r = banKinh3D(n.bac)
      // Unscaled geometry per radius: a scaled parent would also scale the label child.
      let hinh = hinhCau.current.get(r)
      if (!hinh) {
        hinh = new SphereGeometry(r, 16, 12)
        hinhCau.current.set(r, hinh)
      }
      const mesh = new Mesh(hinh, vl)
      const ghi: VatLieuNode = { node: vl, bac: n.bac }
      if (kq.hubIds.has(n.id)) {
        const nhan = new SpriteText(n.ten, caoNhan(fovCamera(), h), MAU_NHAN)
        // Same face as the 2D labels; regular weight, because over the glowing clusters the
        // 2D hub weight (600) looked heavy.
        nhan.fontFace = font
        nhan.fontWeight = '400'
        nhan.strokeWidth = VIEN_NHAN
        nhan.strokeColor = NEN
        nhan.material.sizeAttenuation = false
        // Drawn after bloom over the composited image, whose depth no longer matches the
        // spheres; on top of everything, like the 2D labels.
        nhan.material.depthTest = false
        nhan.layers.set(LOP_NHAN)
        // Hung by its top edge just under the sphere, so it clears it at any zoom.
        nhan.center.set(0.5, 1)
        nhan.position.y = -(r + 1)
        ghi.nhan = nhan
        mesh.add(nhan)
      }
      vatLieu.set(n.id, ghi)
      return mesh
    },
    [kq, vatLieu],
  )

  // The library disposes a removed mesh's geometry, but three re-uploads a disposed one on
  // its next use, so sharing across rebuilds is safe; only unmount frees the cache.
  useEffect(() => {
    const cache = hinhCau.current
    return () => {
      for (const h of cache.values()) h.dispose()
      cache.clear()
    }
  }, [])

  // Opacity eases to the new target over THOI_GIAN_MO_MS, starting from wherever a
  // previous fade got to, so a fast hover sweep never jumps. The loop ends on arrival and
  // is never scheduled under reduced motion.
  const rafMo = useRef(0)
  // Bumped per fade frame so the link colour accessor gets a new identity and the library
  // re-applies it; the fade itself lives in the node materials' opacity.
  const [buocMo, setBuocMo] = useState(0)
  useEffect(() => {
    const ids = new Set(duLieu.nodes.map((n) => n.id))
    const dich: { v: VatLieuNode; tu: number; den: number }[] = []
    for (const [id, v] of vatLieu) {
      if (!ids.has(id)) {
        vatLieu.delete(id)
        continue
      }
      dich.push({ v, tu: v.node.opacity, den: alphaNode(id, sang, trangThai) })
    }
    const ap = (v: VatLieuNode, mo: number) => {
      v.node.opacity = mo
      v.node.emissiveIntensity = PHAT_SANG * mo
      if (v.nhan) {
        v.nhan.material.transparent = true
        v.nhan.material.opacity = mo
      }
    }
    if (giamChuyenDong || dich.every((d) => d.tu === d.den)) {
      for (const d of dich) ap(d.v, d.den)
      return
    }
    const t0 = performance.now()
    const buoc = () => {
      const k = Math.min(1, Math.max(0, (performance.now() - t0) / THOI_GIAN_MO_MS))
      for (const d of dich) ap(d.v, k >= 1 ? d.den : d.tu + (d.den - d.tu) * k)
      setBuocMo((b) => b + 1)
      rafMo.current = k >= 1 ? 0 : requestAnimationFrame(buoc)
    }
    // Labels start from the sphere's opacity too, so the first frame applies nothing new.
    for (const d of dich) ap(d.v, d.tu)
    rafMo.current = requestAnimationFrame(buoc)
    return () => cancelAnimationFrame(rafMo.current)
  }, [sang, trangThai, duLieu.nodes, vatLieu, giamChuyenDong])

  // Hub labels are fixed-size sprites, so close hubs overlap and one near the edge is cut
  // off. Each pass projects the labels to the screen and hides those that collide with a
  // hub that outranks them (brighter first, degree breaks ties) or leave the frame. Camera,
  // layout and opacity-target changes drive it (the orbit loop does not run under reduced
  // motion), throttled so a drag costs one pass per tick.
  const henNhan = useRef(0)
  const capNhatNhan = useCallback(() => {
    const g = fg.current
    if (!g) return
    if (![...vatLieu.values()].some((v) => v.nhan)) return
    const cam = g.camera() as Camera
    cam.updateMatrixWorld?.()
    const { width: w, height: h } = cur.current
    const diem = new Vector3()
    const ungVien: UngVienNhan[] = []
    for (const [id, v] of vatLieu) {
      const nhan = v.nhan
      if (!nhan) continue
      nhan.getWorldPosition(diem).project(cam)
      // Behind the camera the projection mirrors; such a label is never on screen.
      if (!(diem.z <= 1)) continue
      const cao = CHU_NHAN_PX
      const rong = nhan.scale.y > 0 ? (nhan.scale.x / nhan.scale.y) * cao : cao
      // The label hangs from its top-centre anchor.
      ungVien.push({ id, x: ((diem.x + 1) / 2) * w - rong / 2, y: ((1 - diem.y) / 2) * h, rong, cao, uuTien: v.node.opacity * UU_TIEN_SANG + v.bac })
    }
    const giu = chonNhan3D(ungVien, w, h)
    for (const [id, v] of vatLieu) if (v.nhan) v.nhan.visible = giu.has(id)
  }, [vatLieu])
  const lenLichNhan = useCallback(() => {
    if (henNhan.current) return
    henNhan.current = window.setTimeout(() => {
      henNhan.current = 0
      capNhatNhan()
    }, NHIP_NHAN_MS)
  }, [capNhatNhan])
  useEffect(() => {
    const ctl = fg.current?.controls() as EventTarget | undefined
    ctl?.addEventListener('change', lenLichNhan)
    return () => {
      ctl?.removeEventListener('change', lenLichNhan)
      window.clearTimeout(henNhan.current)
      henNhan.current = 0
    }
  }, [lenLichNhan])
  useEffect(() => {
    lenLichNhan()
  }, [lenLichNhan, width, height])
  // Ranking follows opacity, which a hover changes without moving the camera. The second
  // pass lands after the fade, when opacities have reached their targets.
  useEffect(() => {
    lenLichNhan()
    const sau = window.setTimeout(lenLichNhan, THOI_GIAN_MO_MS + NHIP_NHAN_MS)
    return () => window.clearTimeout(sau)
  }, [lenLichNhan, sang, trangThai])

  useEffect(() => {
    const cao = caoNhan(fovCamera(), height)
    for (const v of vatLieu.values()) if (v.nhan && v.nhan.textHeight !== cao) v.nhan.textHeight = cao
  }, [height, vatLieu])

  useEffect(() => {
    dangGan.current = true
    return () => {
      dangGan.current = false
    }
  }, [])

  useEffect(() => {
    const g = fg.current
    if (!g || daGanBloom.current) return
    daGanBloom.current = true
    const renderer = g.renderer()
    const khiMatContext = () => setMatContext(true)
    renderer.domElement.addEventListener('webglcontextlost', khiMatContext)
    g.lights([new AmbientLight(0xffffff, ANH_SANG_NEN), new DirectionalLight(0xffffff, ANH_SANG_HUONG)])
    // backgroundColor only sets the clear colour, which three encodes for the screen even
    // when the composer clears a linear render target, so OutputPass would lift #0d0c0b to
    // a grey brown; a scene background is cleared in the target's colour space.
    g.scene().background = new Color(...nenTruocToneMapping())
    // OutputPass applies the renderer's tone mapping. Neutral keeps the dark end far closer
    // to the input than ACES and the other curves, while a sphere core that light and
    // emissive push past 1.0 compresses toward white instead of clipping flat. It still
    // darkens: its shader subtracts a flat 0.04 once the smallest channel is >= 0.08 and
    // m - 6.25 m^2 below that. The background is pre-compensated (nenTruocToneMapping) so it
    // renders at its token colour, but only at exposure 1; other dark composites render
    // slightly darker than their input.
    renderer.toneMapping = NeutralToneMapping
    renderer.toneMappingExposure = 1
    const composer = g.postProcessingComposer()
    const bloom = new UnrealBloomPass(new Vector2(width, height), BLOOM_CUONG_DO, BLOOM_BAN_KINH, BLOOM_NGUONG)
    const nhan = new PassNhan(g.scene(), g.camera())
    const output = new OutputPass()
    composer.addPass(bloom)
    composer.addPass(nhan)
    composer.addPass(output)
    return () => {
      // Removed before the forceContextLoss timer below, which fires this very event: an
      // intentional unmount must not look like a failure.
      renderer.domElement.removeEventListener('webglcontextlost', khiMatContext)
      // EffectComposer.dispose does not dispose the passes added to it.
      for (const pass of [bloom, nhan, output]) {
        composer.removePass(pass)
        pass.dispose()
      }
      daGanBloom.current = false
      // Chrome caps live WebGL contexts (~16) and renderer.dispose does not release one.
      // StrictMode runs a simulated unmount first; the remount flips dangGan back before
      // this timer fires, so only a real unmount loses the context. The renderer is taken
      // now: by the time the timer runs the library instance may be torn down.
      setTimeout(() => {
        if (!dangGan.current) renderer.forceContextLoss()
      }, 0)
    }
    // Once per mount: resizing is handled by the library's composer.setSize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Idle orbit around the controls target until the first pointerdown/wheel.
  useEffect(() => {
    const el = khung.current
    if (giamChuyenDong || !el) return
    let raf = 0
    let truoc = performance.now()
    const dung = () => {
      dungXoay.current = true
    }
    el.addEventListener('pointerdown', dung, { capture: true })
    el.addEventListener('wheel', dung, { capture: true, passive: true })
    const buoc = (t: number) => {
      if (dungXoay.current) return
      const g = fg.current
      const p = g?.camera().position
      if (g && p && performance.now() >= tweenDen.current) {
        const ctl = g.controls() as DieuKhienQuay
        const tx = ctl.target?.x ?? 0
        const tz = ctl.target?.z ?? 0
        const a = TOC_DO_XOAY * ((t - truoc) / 1000)
        const dx = p.x - tx
        const dz = p.z - tz
        p.x = tx + dx * Math.cos(a) - dz * Math.sin(a)
        p.z = tz + dx * Math.sin(a) + dz * Math.cos(a)
        // The controls re-aim the camera at their target, which keeps the fitted look-at.
        ctl.update?.()
      }
      truoc = t
      raf = requestAnimationFrame(buoc)
    }
    raf = requestAnimationFrame(buoc)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerdown', dung, { capture: true })
      el.removeEventListener('wheel', dung, { capture: true })
    }
  }, [giamChuyenDong])

  const thuBay = useCallback(
    (id: string): boolean => {
      const { nodeTheoId: theoId, keCan: ke, giamChuyenDong: giam } = cur.current
      const n = theoId.get(id) as Node | undefined
      if (!n || !coToaDo(n)) return false
      let toa = 0
      for (const kId of ke.get(id) ?? []) {
        const k = theoId.get(kId) as Node | undefined
        if (k && coToaDo(k)) toa = Math.max(toa, Math.hypot(k.x - n.x, k.y - n.y, k.z - n.z) + banKinh3D(k.bac))
      }
      const xa = Math.max(KHOANG_BAY_TOI_THIEU, toa * HE_SO_KHOANG_BAY)
      // Approach along the current view direction: the origin-node ray swung the camera
      // across the graph. A camera sitting on the node has no direction, so it looks down -z.
      const p = fg.current?.camera().position ?? { x: n.x, y: n.y, z: n.z }
      let hx = p.x - n.x
      let hy = p.y - n.y
      let hz = p.z - n.z
      const dai = Math.hypot(hx, hy, hz)
      if (dai < 1e-6) [hx, hy, hz] = [0, 0, 1]
      else [hx, hy, hz] = [hx / dai, hy / dai, hz / dai]
      const d = giam ? 0 : THOI_GIAN_BAY_MS
      dungXoay.current = true
      batDauTween(d)
      fg.current?.cameraPosition({ x: n.x + hx * xa, y: n.y + hy * xa, z: n.z + hz * xa }, { x: n.x, y: n.y, z: n.z }, d)
      return true
    },
    [batDauTween],
  )

  // onEngineStop fires before three-forcegraph copies the final positions into the meshes,
  // and zoomToFit measures mesh world matrices: fitting at once frames every node at the
  // origin (reduced motion, where all ticks are warmup) or a stale layout (a refit after the
  // visible set changed). By the next frame the positions are copied but not always
  // rendered, so the world matrices are refreshed before measuring.
  const rafKhung = useRef(0)
  useEffect(() => () => cancelAnimationFrame(rafKhung.current), [])
  const { bayToi, huyBay, onEngineTick: tickBay, onEngineStop: dungBay, nguoiDungDiChuyen } = useChoBay(duLieu.nodes, thuBay, () => {
    cancelAnimationFrame(rafKhung.current)
    rafKhung.current = requestAnimationFrame(() => {
      rafKhung.current = 0
      const g = fg.current
      if (!g) return
      const d = cur.current.giamChuyenDong ? 0 : THOI_GIAN_MO_DAU_MS
      batDauTween(d)
      g.scene().updateMatrixWorld()
      g.zoomToFit(d, PADDING_FIT)
    })
  }, duLieu.idTamHien ?? null, duChoVuaKhung(width, height), { tapTrungId: trangThai.tapTrungId, khoaNhin: duLieu.khoaNhin ?? '' })

  // Also under reduced motion (the orbit below is skipped there): user input cancels the
  // end-of-layout refit.
  useEffect(() => {
    const el = khung.current
    if (!el) return
    el.addEventListener('pointerdown', nguoiDungDiChuyen, { capture: true })
    el.addEventListener('wheel', nguoiDungDiChuyen, { capture: true, passive: true })
    return () => {
      el.removeEventListener('pointerdown', nguoiDungDiChuyen, { capture: true })
      el.removeEventListener('wheel', nguoiDungDiChuyen, { capture: true })
    }
  }, [nguoiDungDiChuyen])

  const onEngineTick = useCallback(() => {
    tickBay()
    lenLichNhan()
  }, [tickBay, lenLichNhan])
  const onEngineStop = useCallback(() => {
    dungBay()
    lenLichNhan()
  }, [dungBay, lenLichNhan])

  useImperativeHandle(
    dk,
    () => ({
      bayToi,
      huyBay,
      phong(heSo) {
        nguoiDungDiChuyen()
        const g = fg.current
        const p = g?.camera().position
        if (!g || !p) return
        // Dolly toward the controls target: scaling about the world origin would overshoot
        // past a node the camera is looking at far from it.
        const t = (g.controls() as DieuKhienQuay).target ?? { x: 0, y: 0, z: 0 }
        const d = cur.current.giamChuyenDong ? 0 : THOI_GIAN_PHONG_MS
        dungXoay.current = true
        batDauTween(d)
        g.cameraPosition(
          { x: t.x + (p.x - t.x) / heSo, y: t.y + (p.y - t.y) / heSo, z: t.z + (p.z - t.z) / heSo },
          { x: t.x, y: t.y, z: t.z },
          d,
        )
      },
      vuaKhung() {
        const d = cur.current.giamChuyenDong ? 0 : THOI_GIAN_BAY_MS
        dungXoay.current = true
        batDauTween(d)
        fg.current?.zoomToFit(d, PADDING_FIT)
      },
    }),
    [bayToi, huyBay, batDauTween, nguoiDungDiChuyen],
  )

  // Keyed on view state, unlike 2D: three-forcegraph re-digests photons per link by index
  // and keeps the ones in flight, so a new identity only adds or drops particles on links
  // whose count changed (pinned by hatDoThi3D.test.ts).
  const soHat = useCallback(
    (l: Link): number => soHatCanh(l, giamChuyenDong, trangThai, duLieu.kq),
    [giamChuyenDong, trangThai, duLieu.kq],
  )

  // Per-link alpha is not available on 3D lines, so dimmed links fall back to a muted
  // colour that is pre-compensated for tone mapping. While nodes fade the colour follows
  // their live opacity (same timing and easing); under reduced motion it jumps to the target.
  // buocMo gives the accessor a new identity per frame so the library re-applies it.
  const mauCanh = useCallback(
    (l: Link): string => {
      const a = idCuaDau(l.source)
      const b = idCuaDau(l.target)
      const dauMo = (id: string) => (giamChuyenDong ? undefined : vatLieu.get(id)?.node.opacity) ?? alphaNode(id, sang, trangThai)
      const mo = Math.min(dauMo(a), dauMo(b))
      // Endpoints are still id strings on the library's first digest, before it links them.
      const n = nodeTheoId.get(a)
      const sangMau = n ? mauCuaNode(duLieu.kq, n) : MAU_TRUNG_TINH
      // One fixed floor (the higher dimmed level): deriving it from the new state would
      // jump the colour when un-hovering inside an isolate, where live opacity is still 0.18.
      // Quantised so most fade frames reuse a colour string and the library keeps its materials.
      const t = Math.round(Math.min(1, Math.max(0, (mo - ALPHA_MO) / (1 - ALPHA_MO))) * SO_BUOC_MAU) / SO_BUOC_MAU
      if (t >= 1) return sangMau
      return t <= 0 ? MAU_CANH_MO : tronMau(MAU_CANH_MO, sangMau, t)
    },
    // buocMo is a deliberate re-apply key, not a value the accessor reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sang, trangThai, duLieu.kq, nodeTheoId, vatLieu, giamChuyenDong, buocMo],
  )

  const { onNodeClick, onBackgroundClick } = useBamNode(onBamNode, onBamDoiNode, onBamNen)

  if (matContext) throw new Error('WebGL context lost')

  return (
    <div ref={khung} style={{ width, height }}>
      <ForceGraph3D<NodeDoThi, LinkDoThi>
        ref={fg}
        graphData={duLieu}
        width={width}
        height={height}
        backgroundColor={NEN}
        showNavInfo={false}
        // Goes into the tooltip's innerHTML, see thoatHtml.
        nodeLabel={(n) => thoatHtml(n.ten)}
        nodeThreeObject={nodeThreeObject}
        linkColor={mauCanh}
        linkOpacity={OPACITY_CANH}
        linkDirectionalParticles={soHat}
        linkDirectionalParticleSpeed={TOC_DO_HAT}
        linkDirectionalParticleWidth={BE_RONG_HAT}
        linkDirectionalParticleColor={mauHat}
        enableNodeDrag
        onNodeDragEnd={(n) => {
          n.fx = undefined
          n.fy = undefined
          n.fz = undefined
        }}
        warmupTicks={giamChuyenDong ? TICK_TONG : 0}
        cooldownTicks={giamChuyenDong ? 0 : TICK_TONG}
        onEngineTick={onEngineTick}
        onEngineStop={onEngineStop}
        onNodeClick={onNodeClick}
        onNodeHover={(n) => onHover(n?.id ?? null)}
        onBackgroundClick={onBackgroundClick}
      />
    </div>
  )
})

export default DoThiCanvas3D
