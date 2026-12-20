// server/src/giongLocalRoutes.ts
//
// Danh sách giọng clone cục bộ (VieNeu) do dub-worker sở hữu và đẩy nguyên
// danh sách sang đây; editor đọc lại để mời chọn. Nằm dưới /api/agent/* nên
// đã đi qua bearer + chiAdmin của registerAgentRoutes.
import type { Context, Hono } from 'hono'
import type { Db } from './db.js'
import type { Env } from './env.js'
import { kiemDanhSachGiongLocal } from './giongLocal.js'

export function registerGiongLocalRoutes(
  app: Hono<Env>,
  deps: { db: Pick<Db, 'docGiongLocal' | 'thayGiongLocal'> },
): void {
  // Chép từ agentTasks.ts (docJson) — trùng lặp CÓ CHỦ ĐÍCH: không export helper file-local sang module khác.
  const docJson = async (c: Context<Env>): Promise<Record<string, unknown> | null> => {
    try {
      const body: unknown = await c.req.json()
      return typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }

  app.put('/api/agent/giong-local', async (c) => {
    const ds = kiemDanhSachGiongLocal(await docJson(c))
    if (ds === null) return c.json({ error: 'invalid_body' }, 400)
    await deps.db.thayGiongLocal(ds)
    return c.json({ ok: true })
  })

  app.get('/api/agent/giong-local', async (c) => c.json({ giong: await deps.db.docGiongLocal() }))
}
