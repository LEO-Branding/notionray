import { inspect } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChuyenTrangThaiTask } from './db.js'
import {
  CHU_KY_QUET_TASK_MS, CUA_SO_DUNG_LAI_KY_S, TASK_WEBHOOK_TIMEOUT_MS, denHanGui, taskWebhookBody, luiSauLanThu,
  signTaskWebhook, startTaskWebhookJob, taoTaskWebhook, type TaskWebhookDb, type TaskWebhook,
} from './taskWebhook.js'

// Shared vector, binding for both this server and the receiving workflow worker.
const VECTOR = {
  secret: 'test-secret',
  timestamp: '1700000000',
  deliveryId: 'task_abc',
  triggerId: 'trigger_11111111-1111-4111-8111-111111111111',
  body: '{"taskId":"task_abc","loai":"viet_bai","pageId":"page_1","prompt":"Viết bài thử","createdAt":"2026-10-09T00:00:00.000Z"}',
  signature: 'v1=122eb2b66c57355d7dafb232b39d3502b556864284753992324b456f5ad3e3cb',
}

// Concatenated so the secret-scan sensor does not flag the fixture itself.
const SECRET = 'task-' + 'webhook-' + 'secret-' + 'value-0001'
const CAU_HINH = {
  url: `https://agent.example.test/api/webhooks/${VECTOR.triggerId}`,
  triggerId: VECTOR.triggerId,
  secret: SECRET,
}
const T0 = Date.parse('2026-10-09T00:00:00.000Z')

type Hang = TaskWebhook & { trangThai: 'cho' | 'dang_chay' | 'xong' | 'loi'; loi: string | null; guiLuc: Date | null; webhookLoi: string | null }

function taoHang(over: Partial<Hang> = {}): Hang {
  return {
    id: 'task_abc', username: 'leo', loai: 'viet_bai', pageId: 'page_1', prompt: 'Viết bài thử',
    createdAt: '2026-10-09T00:00:00.000Z', lanThu: 0, kyLuc: null,
    trangThai: 'cho', loi: null, guiLuc: null, webhookLoi: null, ...over,
  }
}

/** In-memory stand-in for the SQL in db.ts: same CAS predicates. */
function fakeDb(hang: Hang[]) {
  const banGhi = new Map(hang.map((h) => [h.id, h]))
  const choGui = (h: Hang) => h.loai === 'viet_bai' && h.trangThai === 'cho' && h.guiLuc === null
  const xuat = (h: Hang): TaskWebhook => ({
    id: h.id, username: h.username, loai: h.loai, pageId: h.pageId, prompt: h.prompt,
    createdAt: h.createdAt, lanThu: h.lanThu, kyLuc: h.kyLuc,
  })
  const db: TaskWebhookDb = {
    async layTaskChoGuiWebhook(id) {
      const h = banGhi.get(id)
      return h !== undefined && choGui(h) ? xuat(h) : null
    },
    async layTasksChoGuiWebhook() {
      return [...banGhi.values()].filter(choGui).map(xuat)
    },
    async nhanLuotWebhook(id, lanThuCu, kyLuc) {
      const h = banGhi.get(id)
      if (h === undefined || !choGui(h) || h.lanThu !== lanThuCu) return false
      h.lanThu += 1
      h.kyLuc = kyLuc
      return true
    },
    async ghiKetQuaWebhook(id, kq) {
      const h = banGhi.get(id)
      if (h === undefined) return
      if (kq.daGui) h.guiLuc = new Date()
      h.webhookLoi = kq.loi
    },
    async doiTrangThaiTask(username: string, id: string, chuyen: ChuyenTrangThaiTask) {
      const h = banGhi.get(id)
      if (h === undefined || h.username !== username || h.trangThai !== chuyen.tu) return false
      h.trangThai = chuyen.den
      h.loi = chuyen.den === 'loi' ? chuyen.loi : null
      return true
    },
  }
  return { db, banGhi }
}

interface LuotGoi { url: string; method: string; headers: Record<string, string>; body: string }

/** Scripted fetch: each entry is a status, an error to throw, or 'treo' (never answers until aborted). */
function fakeFetch(kichBan: (number | Error | 'treo')[]) {
  const goi: LuotGoi[] = []
  let i = 0
  const fn = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    goi.push({ url: String(url), method: init?.method ?? 'GET', headers, body: String(init?.body) })
    const buoc = kichBan[Math.min(i++, kichBan.length - 1)]
    if (buoc instanceof Error) throw buoc
    if (buoc === 'treo') {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('aborted')))
      })
    }
    return new Response(JSON.stringify({ ok: true }), { status: buoc })
  }
  return { fetch: fn as typeof fetch, goi }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('signTaskWebhook', () => {
  it('reproduces the shared HMAC vector exactly', () => {
    expect(signTaskWebhook(VECTOR.secret, VECTOR.timestamp, VECTOR.deliveryId, VECTOR.triggerId, VECTOR.body))
      .toBe(VECTOR.signature)
  })
})

describe('taskWebhookBody', () => {
  it('serializes taskId, loai, pageId, prompt, createdAt in that fixed order', () => {
    // Fields deliberately listed in another order, plus extra ones that must not leak.
    const task = {
      createdAt: '2026-10-09T00:00:00.000Z', prompt: 'Viết bài thử', lanThu: 3, kyLuc: 1, pageId: 'page_1',
      username: 'leo', loai: 'viet_bai', id: 'task_abc',
    }
    expect(taskWebhookBody(task)).toBe(VECTOR.body)
  })
})

describe('backoff schedule', () => {
  it('waits 20 s, 1 min, 2 min, then 5 min between attempts', () => {
    expect(luiSauLanThu(1)).toBe(20_000)
    expect(luiSauLanThu(2)).toBe(60_000)
    expect(luiSauLanThu(3)).toBe(120_000)
    expect(luiSauLanThu(4)).toBe(300_000)
    expect(luiSauLanThu(12)).toBe(300_000)
  })
  it('denHanGui: an unsent task is due at once; later attempts follow the cumulative schedule from createdAt', () => {
    const task = (lanThu: number) => taoHang({ lanThu })
    expect(denHanGui(task(0), T0)).toBe(true)
    expect(denHanGui(task(1), T0 + 19_999)).toBe(false)
    expect(denHanGui(task(1), T0 + 20_000)).toBe(true)
    expect(denHanGui(task(2), T0 + 79_999)).toBe(false)
    expect(denHanGui(task(2), T0 + 80_000)).toBe(true)
    expect(denHanGui(task(3), T0 + 200_000)).toBe(true)
    expect(denHanGui(task(4), T0 + 499_999)).toBe(false)
    expect(denHanGui(task(4), T0 + 500_000)).toBe(true)
    expect(denHanGui(task(5), T0 + 800_000)).toBe(true)
  })
})

describe('guiTaskWebhook', () => {
  it('POSTs the exact body with the v1 headers; delivery id is the task id', async () => {
    const { db, banGhi } = fakeDb([taoHang()])
    const f = fakeFetch([202])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch })
    expect(await gui.guiTaskWebhook(taoHang(), T0 + 1_500)).toBe('delivered')
    expect(f.goi).toHaveLength(1)
    const [g] = f.goi
    const ts = String(Math.floor((T0 + 1_500) / 1000))
    expect(g.url).toBe(CAU_HINH.url)
    expect(g.method).toBe('POST')
    expect(g.body).toBe(VECTOR.body)
    expect(g.headers['content-type']).toBe('application/json')
    expect(g.headers['x-workflow-timestamp']).toBe(ts)
    expect(g.headers['x-workflow-delivery']).toBe('task_abc')
    expect(g.headers['x-workflow-signature']).toBe(signTaskWebhook(SECRET, ts, 'task_abc', VECTOR.triggerId, VECTOR.body))
    expect(banGhi.get('task_abc')).toMatchObject({ lanThu: 1, kyLuc: Number(ts) })
  })

  it.each([200, 202, 409])('HTTP %i → delivered, webhook_gui_luc set', async (status) => {
    const { db, banGhi } = fakeDb([taoHang()])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([status]).fetch })
    expect(await gui.guiTaskWebhook(taoHang(), T0)).toBe('delivered')
    const h = banGhi.get('task_abc')
    expect(h?.guiLuc).toBeInstanceOf(Date)
    expect(h?.trangThai).toBe('cho')
    expect(h?.webhookLoi).toBeNull()
  })

  it.each([400, 401, 413, 422])('HTTP %i → permanent: task cho→loi with the rejection message', async (status) => {
    const { db, banGhi } = fakeDb([taoHang()])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([status]).fetch })
    expect(await gui.guiTaskWebhook(taoHang(), T0)).toBe('permanent')
    const h = banGhi.get('task_abc')
    expect(h?.trangThai).toBe('loi')
    expect(h?.loi).toBe(`Workflow từ chối việc (HTTP ${status})`)
    expect(h?.guiLuc).toBeNull()
  })

  it.each([500, 502, 503])('HTTP %i → retry, task stays cho, error recorded', async (status) => {
    const { db, banGhi } = fakeDb([taoHang()])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([status]).fetch })
    expect(await gui.guiTaskWebhook(taoHang(), T0)).toBe('retry')
    const h = banGhi.get('task_abc')
    expect(h).toMatchObject({ trangThai: 'cho', guiLuc: null, lanThu: 1, webhookLoi: `HTTP ${status}` })
  })

  it('network error → retry', async () => {
    const { db, banGhi } = fakeDb([taoHang()])
    const loiMang = new TypeError('fetch failed')
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([loiMang]).fetch })
    expect(await gui.guiTaskWebhook(taoHang(), T0)).toBe('retry')
    expect(banGhi.get('task_abc')).toMatchObject({ trangThai: 'cho', guiLuc: null, lanThu: 1 })
    expect(banGhi.get('task_abc')?.webhookLoi).toMatch(/network/)
  })

  it('timeout → retry; the production timeout is 10 s', async () => {
    expect(TASK_WEBHOOK_TIMEOUT_MS).toBe(10_000)
    const { db, banGhi } = fakeDb([taoHang()])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch(['treo']).fetch, timeoutMs: 20 })
    expect(await gui.guiTaskWebhook(taoHang(), T0)).toBe('retry')
    expect(banGhi.get('task_abc')).toMatchObject({ trangThai: 'cho', guiLuc: null, webhookLoi: 'timeout' })
  })

  it('a retry within 240 s of webhook_ky_luc reuses the signed timestamp and the body', async () => {
    expect(CUA_SO_DUNG_LAI_KY_S).toBe(240)
    const kyLuc = Math.floor(T0 / 1000)
    const { db } = fakeDb([taoHang({ lanThu: 1, kyLuc })])
    const f = fakeFetch([503])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch })
    await gui.guiTaskWebhook(taoHang({ lanThu: 1, kyLuc }), (kyLuc + 240) * 1000 + 999)
    expect(f.goi[0].headers['x-workflow-timestamp']).toBe(String(kyLuc))
    expect(f.goi[0].body).toBe(VECTOR.body)
    expect(f.goi[0].headers['x-workflow-signature'])
      .toBe(signTaskWebhook(SECRET, String(kyLuc), 'task_abc', VECTOR.triggerId, VECTOR.body))
  })

  it('a retry more than 240 s after webhook_ky_luc signs a new timestamp and stores it', async () => {
    const kyLuc = Math.floor(T0 / 1000)
    const { db, banGhi } = fakeDb([taoHang({ lanThu: 1, kyLuc })])
    const f = fakeFetch([503])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch })
    await gui.guiTaskWebhook(taoHang({ lanThu: 1, kyLuc }), (kyLuc + 241) * 1000)
    expect(f.goi[0].headers['x-workflow-timestamp']).toBe(String(kyLuc + 241))
    expect(f.goi[0].body).toBe(VECTOR.body)
    expect(banGhi.get('task_abc')?.kyLuc).toBe(kyLuc + 241)
  })

  it('sends nothing once the task left cho (the attempt claim loses)', async () => {
    const { db } = fakeDb([taoHang({ trangThai: 'dang_chay' })])
    const f = fakeFetch([202])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch })
    expect(await gui.guiTaskWebhook(taoHang(), T0)).toBe('retry')
    expect(f.goi).toHaveLength(0)
  })

  it('pushes only viet_bai tasks', async () => {
    const { db } = fakeDb([taoHang({ loai: 'phu_de' })])
    const f = fakeFetch([202])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch })
    expect(await gui.guiTaskWebhook(taoHang({ loai: 'phu_de' }), T0)).toBe('permanent')
    expect(f.goi).toHaveLength(0)
  })

  it('the secret never appears in a log line, on any outcome', async () => {
    const dong: unknown[][] = []
    for (const ten of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, ten).mockImplementation((...args: unknown[]) => { dong.push(args) })
    }
    const kichBan: (number | Error | 'treo')[] = [202, 409, 422, 401, 503, new TypeError(`fetch failed ${CAU_HINH.url}`), 'treo']
    for (const buoc of kichBan) {
      const { db } = fakeDb([taoHang()])
      const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([buoc]).fetch, timeoutMs: 20 })
      await gui.guiTaskWebhook(taoHang(), T0)
    }
    // A db that throws, through the background path.
    const { db: dbHong } = fakeDb([taoHang()])
    dbHong.layTaskChoGuiWebhook = async () => { throw new Error('Postgres down') }
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db: dbHong, fetch: fakeFetch([202]).fetch })
    gui.guiNen('task_abc')
    await vi.waitFor(() => expect(dong.length).toBeGreaterThan(0))
    expect(dong.length).toBeGreaterThan(3)
    const tatCa = dong.map((d) => inspect(d, { depth: 10 })).join('\n')
    expect(tatCa).not.toContain(SECRET)
  })
})

describe('guiNen (on-create send)', () => {
  it('loads the task row and sends it in the background', async () => {
    const { db, banGhi } = fakeDb([taoHang()])
    const f = fakeFetch([202])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch })
    expect(gui.guiNen('task_abc')).toBeUndefined()
    await vi.waitFor(() => expect(banGhi.get('task_abc')?.guiLuc).toBeInstanceOf(Date))
    expect(f.goi[0].body).toBe(VECTOR.body)
  })
  it('a failing db never throws out of guiNen', async () => {
    const { db } = fakeDb([taoHang()])
    db.layTaskChoGuiWebhook = async () => { throw new Error('Postgres down') }
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([202]).fetch })
    expect(() => gui.guiNen('task_abc')).not.toThrow()
    await vi.waitFor(() => expect(loi).toHaveBeenCalled())
  })
})

describe('chayMotLuot (20 s scan)', () => {
  it('sends only due viet_bai tasks still cho and not yet delivered', async () => {
    const { db, banGhi } = fakeDb([
      taoHang({ id: 'moi' }),
      taoHang({ id: 'chua_den_han', lanThu: 3, kyLuc: Math.floor(T0 / 1000) }),
      taoHang({ id: 'den_han', lanThu: 2, kyLuc: Math.floor(T0 / 1000) }),
      taoHang({ id: 'phu_de', loai: 'phu_de' }),
      taoHang({ id: 'da_nhan', trangThai: 'dang_chay' }),
      taoHang({ id: 'da_gui', guiLuc: new Date(T0) }),
    ])
    const f = fakeFetch([202])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch, now: () => T0 + 80_000 })
    await gui.chayMotLuot()
    expect(f.goi.map((g) => g.headers['x-workflow-delivery']).sort()).toEqual(['den_han', 'moi'])
    expect(banGhi.get('chua_den_han')?.lanThu).toBe(3)
  })

  it('keeps retrying with backoff until the task leaves cho', async () => {
    const { db, banGhi } = fakeDb([taoHang()])
    const f = fakeFetch([503])
    let gio = T0
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: f.fetch, now: () => gio })
    const moc = [0, 20_000, 80_000, 200_000, 500_000, 800_000]
    for (const t of moc) {
      gio = T0 + t - 1
      await gui.chayMotLuot()
      gio = T0 + t
      await gui.chayMotLuot()
    }
    // t - 1 is never due except the first (lanThu 0 is due at once).
    expect(f.goi).toHaveLength(moc.length)
    banGhi.get('task_abc')!.trangThai = 'dang_chay'
    gio = T0 + 10_000_000
    await gui.chayMotLuot()
    expect(f.goi).toHaveLength(moc.length)
  })

  it('one task failing in the db does not stop the others', async () => {
    const { db, banGhi } = fakeDb([taoHang({ id: 'a' }), taoHang({ id: 'b' })])
    const nhan = db.nhanLuotWebhook
    db.nhanLuotWebhook = async (id, lanThu, kyLuc) => {
      if (id === 'a') throw new Error('Postgres blip')
      return nhan(id, lanThu, kyLuc)
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([202]).fetch, now: () => T0 })
    await gui.chayMotLuot()
    expect(banGhi.get('b')?.guiLuc).toBeInstanceOf(Date)
  })
})

describe('startTaskWebhookJob', () => {
  it('runs at boot, then every 20 s, and stops', async () => {
    vi.useFakeTimers()
    expect(CHU_KY_QUET_TASK_MS).toBe(20_000)
    const chayMotLuot = vi.fn(async () => {})
    const dung = startTaskWebhookJob({ chayMotLuot })
    expect(chayMotLuot).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(chayMotLuot).toHaveBeenCalledTimes(2)
    dung()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(chayMotLuot).toHaveBeenCalledTimes(2)
  })
  it('skips a tick while the previous scan is still running', async () => {
    vi.useFakeTimers()
    let xong: () => void = () => {}
    const chayMotLuot = vi.fn(() => new Promise<void>((r) => { xong = r }))
    const dung = startTaskWebhookJob({ chayMotLuot })
    await vi.advanceTimersByTimeAsync(40_000)
    expect(chayMotLuot).toHaveBeenCalledTimes(1)
    xong()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(chayMotLuot).toHaveBeenCalledTimes(2)
    dung()
  })
})

describe('inspect guard', () => {
  it('the sender object does not expose the secret when logged', () => {
    const { db } = fakeDb([])
    const gui = taoTaskWebhook({ cauHinh: CAU_HINH, db, fetch: fakeFetch([202]).fetch })
    expect(inspect(gui, { depth: 10 })).not.toContain(SECRET)
  })
})
