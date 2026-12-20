import { describe, expect, it } from 'vitest'
import ThreeForceGraph, { type LinkObject } from 'three-forcegraph'
import { idCuaDau } from './duLieuDoThi'

// DoThiCanvas3D keys its particle accessor on hover/focus, unlike the 2D renderer, which
// keeps it stable and resizes `__photons` by hand. That is only safe because
// three-forcegraph digests each link's photons by index and keeps the ones in flight.
// This pins that library behaviour: an upgrade that rebuilds them fails here.

type L = LinkObject & { __photonsObj?: { children: { __progressRatio?: number }[] } }

const digest = () => new Promise((r) => setTimeout(r, 10))

describe('three-forcegraph: hạt khi accessor đổi danh tính', () => {
  it('cạnh không đổi số hạt giữ nguyên hạt đang bay; cạnh đổi số chỉ thêm/bớt', async () => {
    const links: L[] = [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }]
    const g = new ThreeForceGraph()
      .graphData({ nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], links })
      .linkDirectionalParticles(() => 2)
    await digest()
    for (let i = 0; i < 5; i++) g.tickFrame()
    const [ab, bc] = links
    const bcTruoc = [...bc.__photonsObj!.children]
    const tienDo = bcTruoc.map((p) => p.__progressRatio)
    const abTruoc = [...ab.__photonsObj!.children]
    expect(bcTruoc).toHaveLength(2)
    expect(tienDo.every((x) => typeof x === 'number' && x > 0)).toBe(true)

    g.linkDirectionalParticles((l: L) => (idCuaDau(l.source) === 'a' ? 3 : 2))
    await digest()

    expect(bc.__photonsObj!.children).toEqual(bcTruoc)
    bc.__photonsObj!.children.forEach((p, i) => expect(p).toBe(bcTruoc[i]))
    expect(bc.__photonsObj!.children.map((p) => p.__progressRatio)).toEqual(tienDo)
    expect(ab.__photonsObj!.children).toHaveLength(3)
    expect(ab.__photonsObj!.children[0]).toBe(abTruoc[0])
    expect(ab.__photonsObj!.children[1]).toBe(abTruoc[1])
  })
})
