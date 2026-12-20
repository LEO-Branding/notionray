import type pg from 'pg'
import type { Db, DemoRow } from './kieu.js'

interface DemoDbRow {
  id: string
  owner: string
  page_id: string
  video_id: string
  thu_tu: number
}

const COT = 'id, owner, page_id, video_id, thu_tu'

function mapDemo(r: DemoDbRow): DemoRow {
  return { id: r.id, owner: r.owner, pageId: r.page_id, videoId: r.video_id, thuTu: r.thu_tu }
}

export function taoDbDemo(pool: pg.Pool): Pick<Db, 'listDemo' | 'docDemo' | 'listDemoCuaChu' | 'ghimDemo' | 'boGhimDemo'> {
  return {
    async listDemo(gioiHan) {
      const res = await pool.query<DemoDbRow>(`SELECT ${COT} FROM dubbing_demo ORDER BY thu_tu, tao_luc LIMIT $1`, [gioiHan])
      return res.rows.map(mapDemo)
    },
    async docDemo(id) {
      const res = await pool.query<DemoDbRow>(`SELECT ${COT} FROM dubbing_demo WHERE id = $1`, [id])
      return res.rows[0] ? mapDemo(res.rows[0]) : null
    },
    async listDemoCuaChu(owner) {
      const res = await pool.query<DemoDbRow>(`SELECT ${COT} FROM dubbing_demo WHERE owner = $1 ORDER BY thu_tu, tao_luc`, [owner])
      return res.rows.map(mapDemo)
    },
    async ghimDemo(r) {
      // DO NOTHING + re-select (not DO UPDATE) keeps the public id stable for an already pinned page.
      const ins = await pool.query(
        `INSERT INTO dubbing_demo (id, owner, page_id, video_id, thu_tu)
         SELECT $1, $2, $3, $4, coalesce(max(thu_tu), 0) + 1 FROM dubbing_demo
         ON CONFLICT (owner, page_id) DO NOTHING`,
        [r.id, r.owner, r.pageId, r.videoId],
      )
      if (ins.rowCount === 1) return { id: r.id, moi: true }
      const cu = await pool.query<{ id: string }>('SELECT id FROM dubbing_demo WHERE owner = $1 AND page_id = $2', [r.owner, r.pageId])
      return { id: cu.rows[0].id, moi: false }
    },
    async boGhimDemo(owner, id) {
      const res = await pool.query('DELETE FROM dubbing_demo WHERE owner = $1 AND id = $2', [owner, id])
      return (res.rowCount ?? 0) > 0
    },
  }
}
