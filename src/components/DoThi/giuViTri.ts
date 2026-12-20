import type { NodeDoThi } from './duLieuDoThi'

// Own module so the eager dialog shell, which only needs duLieuDoThi, does not carry it.
const TRUONG_VI_TRI = ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const

/** Carries the layout the force simulation wrote (positions and velocities) from the previous
 *  derive onto fresh nodes, so a workspace sync does not restart the layout. Pins (fx/fy/fz)
 *  are user intent for one drag and are never carried. */
export function giuViTri(moi: NodeDoThi[], cu: ReadonlyMap<string, NodeDoThi>): void {
  for (const n of moi) {
    const truoc = cu.get(n.id) as Record<string, unknown> | undefined
    if (truoc === undefined) continue
    const dich = n as unknown as Record<string, unknown>
    for (const k of TRUONG_VI_TRI) {
      const v = truoc[k]
      if (typeof v === 'number' && Number.isFinite(v)) dich[k] = v
    }
  }
}
