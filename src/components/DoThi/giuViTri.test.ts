import { describe, expect, it } from 'vitest'
import type { PageMeta } from '../../collab/workspace'
import { dungDuLieuDoThi, type NodeDoThi } from './duLieuDoThi'
import { giuViTri } from './giuViTri'

const trang = (id: string): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: '2026-09-06T00:00:00.000Z' })
const TAT = { canhChaCon: false }

describe('giuViTri', () => {
  const nut = (id: string): NodeDoThi => dungDuLieuDoThi([trang(id)], [], TAT).nodes[0]
  const them = (n: NodeDoThi) => n as NodeDoThi & Record<string, number | undefined>

  it('copies finite coordinates and velocities by id', () => {
    const cu = nut('a')
    Object.assign(cu, { x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6 })
    const moi = nut('a')
    giuViTri([moi], new Map([['a', cu]]))
    expect(moi).toMatchObject({ x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6 })
  })

  it('skips NaN values, unknown ids and never copies pins', () => {
    const cu = nut('a')
    Object.assign(cu, { x: Number.NaN, y: 2, fx: 9, fy: 9, fz: 9 })
    const moi = nut('a')
    const la = nut('b')
    giuViTri([moi, la], new Map([['a', cu]]))
    expect(them(moi).x).toBeUndefined()
    expect(them(moi).y).toBe(2)
    expect(them(moi).fx).toBeUndefined()
    expect(them(moi).fy).toBeUndefined()
    expect(them(moi).fz).toBeUndefined()
    expect(them(la).y).toBeUndefined()
  })
})
