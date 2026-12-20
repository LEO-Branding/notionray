import { createHmac } from 'node:crypto'
import type { CauHinhTaskWebhook } from './config.js'
import type { Db, TaskWebhook } from './db.js'

export type { TaskWebhook } from './db.js'

/**
 * Pushes each new `viet_bai` task to a workflow worker as a signed webhook.
 * Delivery id = task id, so a resend of the same task is idempotent on the
 * receiving side. Two entry points share one attempt routine: the background
 * send right after `POST /api/agent/tasks` (the 201 never waits on it) and a
 * 20 s scan that retries until the task is delivered or leaves `cho`; the
 * 60 min `cho` sweep in index.ts stays the final bound.
 *
 * The secret only lives in the closure of `taoTaskWebhook`: it is never put on
 * a returned object, a log line, an error or a database column.
 */

export type TaskWebhookDb = Pick<
  Db, 'layTasksChoGuiWebhook' | 'layTaskChoGuiWebhook' | 'nhanLuotWebhook' | 'ghiKetQuaWebhook' | 'doiTrangThaiTask'
>

export type KetQuaGuiTask = 'delivered' | 'permanent' | 'retry'

export const TASK_WEBHOOK_TIMEOUT_MS = 10_000
export const CHU_KY_QUET_TASK_MS = 20_000
/**
 * The receiver accepts a signed timestamp within ±300 s. Reusing the same timestamp
 * (and body) for 240 s keeps a retry byte-identical, so the receiver sees a duplicate
 * delivery rather than a conflicting one, with 60 s left for the 10 s request
 * and clock skew. After that a fresh timestamp is signed; if the receiver already holds
 * the earlier delivery it answers 409, which counts as delivered.
 */
export const CUA_SO_DUNG_LAI_KY_S = 240
const LUI_MS = [20_000, 60_000, 120_000]
const LUI_CUOI_MS = 300_000
const GIOI_HAN_QUET = 50

const DA_GIAO = new Set([200, 202, 409])
const TU_CHOI = new Set([400, 401, 413, 422])

export function signTaskWebhook(
  secret: string, timestamp: string | number, deliveryId: string, triggerId: string, body: string,
): string {
  const mac = createHmac('sha256', secret)
    .update(`v1\n${timestamp}\n${deliveryId}\n${triggerId}\n`)
    .update(body)
    .digest('hex')
  return `v1=${mac}`
}

/** Fixed key order: the bytes are signed, and a retry must resend the very same bytes. */
export function taskWebhookBody(task: Pick<TaskWebhook, 'id' | 'loai' | 'pageId' | 'prompt' | 'createdAt'>): string {
  return JSON.stringify({
    taskId: task.id, loai: task.loai, pageId: task.pageId, prompt: task.prompt, createdAt: task.createdAt,
  })
}

/** Wait after attempt `lanThu` (1-based): 20 s, 1 min, 2 min, then every 5 min. */
export function luiSauLanThu(lanThu: number): number {
  return LUI_MS[lanThu - 1] ?? LUI_CUOI_MS
}

/**
 * Due times are cumulative from `createdAt` because the four webhook columns
 * keep no last-attempt time. After a long outage of this server the overdue
 * attempts go out one per scan tick, which the receiver absorbs as duplicate deliveries.
 */
export function denHanGui(task: Pick<TaskWebhook, 'lanThu' | 'createdAt'>, now: number): boolean {
  if (task.lanThu === 0) return true
  let moc = Date.parse(task.createdAt)
  for (let i = 1; i <= task.lanThu; i++) moc += luiSauLanThu(i)
  return now >= moc
}

export interface TaskWebhookSender {
  guiTaskWebhook(task: TaskWebhook, now: number): Promise<KetQuaGuiTask>
  /** One scan over undelivered tasks; each due task gets one attempt. */
  chayMotLuot(): Promise<void>
  /** Fire-and-forget send of a freshly created task. Never throws. */
  guiNen(id: string): void
}

type KetQuaPost = { status: number } | { loi: string }

/** Error class and errno-style code only: an error message could carry anything. */
function moTaLoi(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown'
  const cause = (err as { cause?: unknown }).cause
  const code = typeof cause === 'object' && cause !== null && typeof (cause as { code?: unknown }).code === 'string'
    ? (cause as { code: string }).code
    : null
  return code === null ? err.name : `${err.name} ${code}`
}

export function taoTaskWebhook(deps: {
  cauHinh: CauHinhTaskWebhook
  db: TaskWebhookDb
  fetch?: typeof fetch
  timeoutMs?: number
  now?: () => number
}): TaskWebhookSender {
  const { cauHinh, db } = deps
  const goiFetch = deps.fetch ?? fetch
  const timeoutMs = deps.timeoutMs ?? TASK_WEBHOOK_TIMEOUT_MS
  const layGio = deps.now ?? (() => Date.now())

  const post = async (task: TaskWebhook, timestamp: string, body: string): Promise<KetQuaPost> => {
    const ctrl = new AbortController()
    const henGio = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await goiFetch(cauHinh.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-workflow-timestamp': timestamp,
          'x-workflow-delivery': task.id,
          'x-workflow-signature': signTaskWebhook(cauHinh.secret, timestamp, task.id, cauHinh.triggerId, body),
        },
        body,
        // A redirect is not a delivery; surface it as a status and retry.
        redirect: 'manual',
        signal: ctrl.signal,
      })
      // Free the socket; the answer body carries nothing the sender needs.
      await res.body?.cancel().catch(() => {})
      return { status: res.status }
    } catch (err) {
      return { loi: ctrl.signal.aborted ? 'timeout' : `network (${moTaLoi(err)})` }
    } finally {
      clearTimeout(henGio)
    }
  }

  const guiTaskWebhook = async (task: TaskWebhook, now: number): Promise<KetQuaGuiTask> => {
    // `phu_de`/`long_tieng` belong to the dub-worker; never push nor fail them.
    if (task.loai !== 'viet_bai') return 'permanent'
    const nowS = Math.floor(now / 1000)
    const kyLuc = task.kyLuc !== null && Math.abs(nowS - task.kyLuc) <= CUA_SO_DUNG_LAI_KY_S ? task.kyLuc : nowS
    // Lost claim: the task left `cho`, was delivered, or the other entry point is sending this attempt.
    if (!(await db.nhanLuotWebhook(task.id, task.lanThu, kyLuc))) return 'retry'
    const lanThu = task.lanThu + 1
    const kq = await post(task, String(kyLuc), taskWebhookBody(task))

    if ('status' in kq && DA_GIAO.has(kq.status)) {
      await db.ghiKetQuaWebhook(task.id, { daGui: true, loi: null })
      console.info('[task-webhook] đã giao task cho worker', { task: task.id, lanThu, status: kq.status })
      return 'delivered'
    }
    if ('status' in kq && TU_CHOI.has(kq.status)) {
      await db.ghiKetQuaWebhook(task.id, { daGui: false, loi: `HTTP ${kq.status}` })
      // CAS: if a worker already claimed the task, its outcome stands.
      await db.doiTrangThaiTask(task.username, task.id, {
        tu: 'cho', den: 'loi', loi: `Workflow từ chối việc (HTTP ${kq.status})`,
      })
      console.error('[task-webhook] worker từ chối task', { task: task.id, lanThu, status: kq.status })
      return 'permanent'
    }
    const loi = 'status' in kq ? `HTTP ${kq.status}` : kq.loi
    await db.ghiKetQuaWebhook(task.id, { daGui: false, loi })
    console.warn('[task-webhook] chưa giao được, sẽ thử lại', { task: task.id, lanThu, loi })
    return 'retry'
  }

  const chayMotLuot = async (): Promise<void> => {
    const ds = await db.layTasksChoGuiWebhook(GIOI_HAN_QUET)
    for (const task of ds) {
      // Fresh clock per task: one scan can take several 10 s timeouts, and a
      // stale timestamp would fall outside the receiver's window and read as a 401.
      const now = layGio()
      if (task.loai !== 'viet_bai' || !denHanGui(task, now)) continue
      try {
        await guiTaskWebhook(task, now)
      } catch (err) {
        console.error('[task-webhook] lượt gửi lỗi', { task: task.id }, err)
      }
    }
  }

  const guiNen = (id: string): void => {
    void (async () => {
      const task = await db.layTaskChoGuiWebhook(id)
      if (task !== null) await guiTaskWebhook(task, layGio())
    })().catch((err: unknown) => {
      console.error('[task-webhook] gửi lúc tạo task lỗi, lượt quét sẽ gửi lại', { task: id }, err)
    })
  }

  return { guiTaskWebhook, chayMotLuot, guiNen }
}

/** Same shape as `startThongBaoJob`: first scan at boot, no overlapping scans, returns a stop function. */
export function startTaskWebhookJob(sender: Pick<TaskWebhookSender, 'chayMotLuot'>, chuKyMs = CHU_KY_QUET_TASK_MS): () => void {
  let dangChay = false
  const tick = (): void => {
    if (dangChay) return
    dangChay = true
    sender.chayMotLuot()
      .catch((err: unknown) => console.error('[task-webhook] lượt quét lỗi', err))
      .finally(() => { dangChay = false })
  }
  tick()
  const timer = setInterval(tick, chuKyMs)
  return () => clearInterval(timer)
}
