import { createHash, randomBytes } from 'node:crypto'
import type { Hono, MiddlewareHandler } from 'hono'
import type { TranNguoiDung } from './config.js'
import { workerConLamDuoc, type Db } from './db.js'
import type { Env } from './env.js'
import { workspaceDocName } from './orphanGc.js'
import { docCayTrang } from './publicTree.js'
import { kiemTran } from './tran.js'

/** Trần MỖI file — khớp trần bodyLimit toàn cục /api/* (app.ts): raw body nên
 *  "10MB" nghĩa đúng là 10MB (multipart thì boundary/header đã ăn vào trần). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

/**
 * Whitelist mime được phép serve NGUYÊN VĂN với Content-Disposition inline.
 * MỌI thứ ngoài danh sách → application/octet-stream + attachment. Đây là lá
 * chắn XSS chứ không phải làm đẹp: file được serve SAME-ORIGIN với app (nơi
 * localStorage đang giữ apiKey), nên một file text/html hay image/svg+xml
 * (SVG chạy được <script>) được echo đúng mime là đường đọc thẳng dữ liệu
 * phiên. Lọc ở lúc GHI (lưu mime đã lọc vào DB) để một hàng cũ không bao giờ
 * trở nên nguy hiểm khi ai đó sửa route đọc sau này.
 */
const SAFE_MIME =
  /^(image\/(png|jpeg|gif|webp|avif)|video\/(mp4|webm)|audio\/(mpeg|mp4|ogg|wav|webm|aac|flac)|application\/pdf)$/

export function pickMime(claimed: string | undefined): string {
  // Cắt tham số phụ (vd "; charset=") — so khớp trên mime trần.
  const bare = (claimed ?? '').split(';')[0].trim().toLowerCase()
  return SAFE_MIME.test(bare) ? bare : 'application/octet-stream'
}

/**
 * Route upload/đọc file. Tách khỏi app.ts vì app.ts đã gánh 3 nhóm route
 * (legacy state, snapshots, OIDC/keys) — và để test file chỉ cần fake Db +
 * bearer, không phải dựng cả OIDC.
 *
 * GET /api/files/:id CỐ Ý không auth (capability URL — id 24 byte ngẫu nhiên,
 * 192 bit): <img src> không gửi được header Authorization, giữ Bearer trên GET
 * nghĩa là resolveFileUrl + objectURL cache phía client và mất sạch HTTP cache.
 * Mô hình secret-link (như Notion/Slack) — người dùng đã duyệt đánh đổi này.
 * POST vẫn bắt buộc Bearer.
 */
export function registerFileRoutes(
  app: Hono<Env>,
  deps: { db: Db; bearer: MiddlewareHandler<Env>; tran: TranNguoiDung },
): void {
  // Middleware chỉ khớp ĐÚNG path /api/files (không có wildcard) nên GET theo
  // id ở dưới không đi qua bearer — cùng cơ chế app.use('/api/state', bearer)
  // so với '/api/snapshots/*' bên app.ts.
  app.use('/api/files', deps.bearer)

  app.post('/api/files', async (c) => {
    let owner = c.get('username')
    // The worker uploads with the admin key but the file belongs to the task's
    // owner (dedup, quota, and `/xong` checks all key on it). Any query that
    // cannot be honoured is a 400: silently falling back to the admin would
    // store a user's sprite under the wrong account. A finished task is
    // rejected too, so a worker retry after `/xong` never lands on the admin.
    const taskId = c.req.query('taskId')
    if (taskId !== undefined) {
      const laAdmin = (await deps.db.docNguoiDung(owner))?.role === 'admin'
      const chu = laAdmin && taskId !== '' ? await deps.db.layChuTask(taskId) : null
      const task = chu !== null ? await deps.db.layTask(chu.username, taskId) : null
      if (chu === null || task === null || !workerConLamDuoc(task)) return c.json({ error: 'invalid_body' }, 400)
      owner = chu.username
    }
    const data = new Uint8Array(await c.req.arrayBuffer())
    if (data.byteLength === 0) return c.json({ error: 'empty' }, 400)
    // bodyLimit toàn cục /api/* đã chặn 413 từ ngoài; kiểm lại ở đây là hàng
    // rào thứ hai rẻ tiền (chunked encoding không mang Content-Length).
    if (data.byteLength > MAX_FILE_BYTES) {
      return c.json({ error: 'too-large', message: 'The file is larger than 10 MB.' }, 413)
    }
    const sha256 = createHash('sha256').update(data).digest('hex')
    // Same bytes already stored by this owner: hand back the existing id, no
    // new row, no quota. Never across owners — a hash match would
    // otherwise leak that someone else holds the same file.
    const trung = await deps.db.timFileTheoHash(owner, sha256)
    if (trung !== null) {
      // Handing an existing row back counts as "seen": the dub worker uploads
      // every sprite before `/xong` links it to a page, so a match against a
      // nearly-expired orphan must restart its 30-day clock — otherwise a GC
      // tick between this upload and `/xong` deletes the file the worker was
      // just told to use.
      await deps.db.danhDauDaThay([trung.id], new Date())
      return c.json({ ...trung, url: `/api/files/${trung.id}`, trung: true }, 200)
    }
    const loiTran = await kiemTran(deps.db, deps.tran, owner, 'tep', data.byteLength)
    if (loiTran !== null) {
      const { message, loai, gioiHan } = loiTran
      return c.json({ error: 'quota-exceeded', message, loai, mb: gioiHan }, 413)
    }
    const id = randomBytes(24).toString('base64url')
    const mime = pickMime(c.req.header('Content-Type'))
    // Tên chỉ để hiển thị/tải xuống — cắt 200 ký tự cùng tinh thần trần label
    // của POST /api/keys (một request không được nhét megabyte vào cột đọc lại).
    const name = (c.req.query('name') ?? 'tệp').slice(0, 200)
    await deps.db.insertFile(id, owner, mime, name, data, sha256)
    return c.json({ id, url: `/api/files/${id}`, name, mime, size: data.byteLength }, 201)
  })

  app.get('/api/files/:id', async (c) => {
    const file = await deps.db.readFile(c.req.param('id'))
    if (file === null) return c.json({ error: 'not-found' }, 404)
    const inline = file.mime !== 'application/octet-stream'
    // filename* theo RFC 5987 — tên file tiếng Việt có dấu phải được encode,
    // header giá trị non-ASCII trần là invalid.
    const encodedName = encodeURIComponent(file.name)
    // Copy sang ArrayBuffer thuần: type của `c.body` (hono bản này) không nhận
    // Uint8Array (runtime thì nhận — nhưng CI typecheck server bắt TS2769).
    // File ≤10MB nên một lần copy là rẻ; `new Uint8Array(view)` luôn cấp
    // ArrayBuffer mới nên không dính SharedArrayBuffer trong type.
    const body = new Uint8Array(file.data).buffer as ArrayBuffer
    return c.body(body, 200, {
      'Content-Type': file.mime,
      // Nội dung bất biến theo id (không có route sửa file) → cache 1 năm.
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
    })
  })

  /** Dung lượng đã dùng + trần của owner — kèm hạng mục hệ thống khi owner đó là admin. */
  const layDung = async (owner: string) => {
    const daDung = await deps.db.sumFileBytes(owner)
    const dung: { daDung: number; tran: number; heThong?: { daDung: number; tran: number } } =
      { daDung, tran: deps.tran.tepMb * 1024 * 1024 }
    if ((await deps.db.docNguoiDung(owner))?.role === 'admin') {
      dung.heThong = { daDung: await deps.db.sumFileBytesToanBo(), tran: deps.tran.tepMbHeThong * 1024 * 1024 }
    }
    return dung
  }

  app.get('/api/files', async (c) => {
    if (c.req.query('loai') !== 'audio') return c.json({ error: 'invalid_query' }, 400)
    const owner = c.get('username')
    // Tiêu đề/độ sống lấy từ CHÍNH workspace của owner (tái dùng decoder của
    // trang công khai). Một ref trỏ vào trang của OWNER KHÁC vì thế hiện chết
    // và không tiêu đề — chấp nhận được ở vòng này.
    const ws = await deps.db.fetchDocument(workspaceDocName(owner))
    const trang = ws === null ? new Map<string, { title: string }>() : docCayTrang(ws)
    const rows = await deps.db.layFileAudio(owner)
    const files = rows.map((f) => {
      const refs = f.refs.map((r) => ({ ...r, tieuDe: trang.get(r.pageId)?.title ?? null, song: trang.has(r.pageId) }))
      // `moCoi` là SỰ THẬT về tham chiếu, không pha thời gian vào: một sprite
      // vừa bị lượt lồng tiếng sau thay khối là mồ côi NGAY, và nhãn phải nói
      // đúng thế (kịch bản S10 đọc nhãn này). Cửa sổ ân hạn cho file vừa tải
      // lên nằm ở nút "Xoá tất cả mồ côi" của modal, nơi nó thực sự cần.
      return {
        id: f.id, name: f.name, mime: f.mime, size: f.size, createdAt: f.createdAt.toISOString(),
        lastSeenAt: f.lastSeenAt.toISOString(), moCoi: !refs.some((r) => r.song), refs,
      }
    })
    return c.json({ files, dung: await layDung(owner) })
  })

  // `app.use('/api/files', bearer)` ở trên chỉ khớp ĐÚNG path /api/files, nên
  // route theo id cần khoá riêng cho DELETE — GET /:id vẫn mở (capability URL).
  app.on('DELETE', '/api/files/:id', deps.bearer)
  app.delete('/api/files/:id', async (c) => {
    const owner = c.get('username')
    const daXoa = await deps.db.xoaFiles(owner, [c.req.param('id')])
    if (daXoa.length === 0) return c.json({ error: 'not-found' }, 404)
    return c.json({ daXoa: 1, dung: await layDung(owner) })
  })

  app.delete('/api/files', async (c) => {
    const owner = c.get('username')
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_body' }, 400)
    }
    const ids = (body as { ids?: unknown } | null)?.ids
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || !ids.every((x) => typeof x === 'string')) {
      return c.json({ error: 'invalid_body' }, 400)
    }
    const daXoa = new Set(await deps.db.xoaFiles(owner, ids as string[]))
    return c.json({ daXoa: daXoa.size, boQua: (ids as string[]).filter((id) => !daXoa.has(id)), dung: await layDung(owner) })
  })
}
