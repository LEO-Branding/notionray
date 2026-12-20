import { randomUUID } from 'node:crypto'
import type { Hono, MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { parseDocumentName } from './collab.js'
import type { TranNguoiDung } from './config.js'
import { EMAIL_RE, MAX_EMAIL, quyetDinhNguoiXem } from './chiaSeDichDanh.js'
import type { CursorPhanHoi, Db } from './db.js'
import type { Env } from './env.js'
import { kiemTraLoi, lamSachChuoi, trichCauHoiTuBytes } from './formCauHoi.js'
import { headerCongKhai } from './headerCongKhai.js'
import { quyetDinhDocTrang } from './publicTree.js'
import { docCay } from './publicTreeCache.js'
import { taoRateLimit } from './rateLimit.js'
import type { Telegram } from './telegram.js'
import { tinThu } from './chuTin.js'
import type { NgonNguHttp } from './ngonNguHttp.js'
import { kiemTranPhanHoi, thongDiepTranPhanHoi } from './tran.js'

/**
 * Trần body nộp, kiểm TRƯỚC khi parse JSON nên không "thấy" mức cắt 4000 ký
 * tự/câu (`MAX_KY_TU_TRA_LOI`, áp SAU parse). 64 KB ≈ 16 câu text đầy 4000 ký
 * tự ASCII, ít hơn nếu có dấu tiếng Việt (2–3 byte/ký tự) — form dài hơn thế
 * ăn 413 ngay lúc buffer. Nới ở đây nếu có form thật vượt mức.
 */
export const MAX_BODY_NOP = 64 * 1024
/** Trần số pageId một lượt `POST /api/form/xoa-phan-hoi` — một cây bị xoá vĩnh viễn hiếm khi quá vài trăm trang. */
export const TRAN_XOA_PHAN_HOI = 500
const MAX_TEN = 200
/** Trang mặc định/tối đa của danh sách phản hồi (F3). Trần form 1000 → tối đa 5 request cho tab Tổng hợp/CSV. */
export const GIOI_HAN_PHAN_HOI_MAC_DINH = 50
export const GIOI_HAN_PHAN_HOI_TOI_DA = 200
/**
 * Nguồn thật là `to_char(nop_luc AT TIME ZONE 'UTC', …)` cố định UTC ở db.ts
 * (`2026-09-13T10:00:00.123456Z`) — KHÔNG còn phụ thuộc DateStyle của session
 * Postgres như `::text` cũ. Regex vẫn nhận thêm dạng `timestamptz::text`
 * (khoảng trắng, offset `+00`) vì fake db trong test mã hoá `nopLuc` ISO vào
 * cursor. Chỉ để từ chối cursor bịa TRƯỚC khi vào SQL, không phải parser.
 */
const NOP_LUC_THO_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(\.\d{1,6})?([+-]\d{2}(?::?\d{2})?|Z)?$/

/**
 * Hợp cú pháp chưa đủ: `2026-02-30`, `25:00`, offset `+99` qua regex nhưng
 * `$3::timestamptz` ném → 503 + `console.error` mỗi request từ một cursor bịa.
 * Không dùng `Date.parse`: V8 khoan dung, 30/02 lăn sang 02/03.
 */
function laNopLucThoHopLe(s: string): boolean {
  const m = NOP_LUC_THO_RE.exec(s)
  if (m === null) return false
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number)
  const ngay = new Date(Date.UTC(y, mo - 1, d))
  if (ngay.getUTCFullYear() !== y || ngay.getUTCMonth() !== mo - 1 || ngay.getUTCDate() !== d) return false
  if (h > 23 || mi > 59 || se > 59) return false
  const offset = m[8]
  if (offset === undefined || offset === 'Z') return true
  const gioLech = Number(offset.slice(1, 3))
  const phutLech = offset.length > 3 ? Number(offset.slice(-2)) : 0
  return gioLech <= 15 && phutLech <= 59
}

export function maHoaCursor(c: CursorPhanHoi): string {
  return Buffer.from(`${c.nopLucTho}|${c.id}`, 'utf8').toString('base64url')
}
/** `null` khi hỏng — route trả 400 `cursor-hong`, không để chuỗi lạ chạm SQL. */
export function giaiMaCursor(s: string): CursorPhanHoi | null {
  let tho: string
  try {
    tho = Buffer.from(s, 'base64url').toString('utf8')
  } catch {
    return null
  }
  const i = tho.indexOf('|')
  if (i <= 0 || i === tho.length - 1) return null
  const nopLucTho = tho.slice(0, i)
  const id = tho.slice(i + 1)
  return laNopLucThoHopLe(nopLucTho) && id.length <= 64 && !id.includes('|') ? { nopLucTho, id } : null
}
/** chat_id Telegram: số nguyên, âm với group/supergroup; 20 chữ số dư sức cho int64. */
const CHAT_ID_RE = /^-?\d{1,20}$/
/** Body 409 nộp trùng (F2) — ba nhánh trả cùng một câu. Client `FormDien.tsx` có bản riêng, hai tsconfig không import chéo được. */
const DA_NOP = { error: 'da-nop', message: 'You have already submitted this form.' } as const

/**
 * Route phản hồi form (F1). Nộp là CỐ Ý không auth — điểm vào của khách vãng
 * lai; đọc/xoá là Bearer của chủ. Không log tên/email/câu trả lời: mọi
 * `console.*` ở đây chỉ mang `{ slug }` hoặc `{ docName }` của chính chủ.
 */
export function registerFormPhanHoiRoutes(
  app: Hono<Env>,
  deps: {
    db: Db
    bearer: MiddlewareHandler<Env>
    tran: TranNguoiDung
    now: () => number
    telegram: Telegram | null
    lang: NgonNguHttp
    keyAuthTuyChon: MiddlewareHandler<Env>
  },
): void {
  const { db } = deps
  // Xô đếm RIÊNG, chặt hơn 300/phút của /p/: mỗi nộp là một INSERT + decode doc.
  // `duongJson: () => true` — client của route này đọc JSON, không phải HTML
  // như /p/*, nên 429 cũng phải cùng khuôn `{ error }` với mọi nhánh lỗi khác.
  app.use('/api/public/form/*', taoRateLimit({ soRequest: 10, cuaSoMs: 60_000, now: deps.now, duongJson: () => true }))
  app.use('/api/public/form/*', deps.keyAuthTuyChon)
  app.use('/api/form/*', deps.bearer)
  app.use('/api/thong-bao/*', deps.bearer)

  /** Modal "Form" (F3): mọi form của chủ + doc chỉ còn phản hồi. */
  app.get('/api/form', async (c) => {
    const owner = c.get('username')
    try {
      const rows = await db.listForms(owner)
      return c.json({
        forms: rows.map((r) => ({
          pageId: r.docName.replace(/^[^/]*\/page:/, ''),
          slug: r.slug,
          title: r.title,
          icon: r.icon,
          yeuCauDanhTinh: r.yeuCauDanhTinh,
          dongNhan: r.dongNhan,
          thongBao: r.thongBao,
          phamVi: r.phamVi,
          soPhanHoi: r.soPhanHoi,
          taoLuc: r.createdAt,
          trangThai: r.cheDo === 'form' ? (r.dongNhan ? 'dong' : 'mo') : 'khong-con-form',
        })),
      }, 200, headerCongKhai)
    } catch (error) {
      console.error('[form] Không đọc được danh sách form.', { owner }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  // `bodyLimit` chặn TRƯỚC KHI buffer hết stream: không có nó, `c.req.text()`
  // vẫn đọc trọn body tới trần toàn cục 10 MiB của `/api/*` (app.ts) rồi mới bị
  // kiểm byte ở dưới từ chối — một khách vãng lai có thể ép server buffer tới
  // 10 MiB mỗi request dù trần thật của route này chỉ 64 KB. Giữ nguyên kiểm
  // byte thủ công bên dưới làm hàng rào thứ hai (đúng `raw` đã đọc, không tin
  // Content-Length).
  app.post('/api/public/form/:slug/nop', bodyLimit({
    maxSize: MAX_BODY_NOP,
    onError: (c) => c.json({ error: 'qua-lon' }, 413, headerCongKhai),
  }), async (c) => {
    const slug = c.req.param('slug')
    let raw: string
    try {
      raw = await c.req.text()
    } catch {
      return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    }
    // Đo byte UTF-8 của chuỗi thật, không tin Content-Length: `raw.length` đếm
    // code unit UTF-16, một câu trả lời có dấu tiếng Việt có thể dài hơn số đó
    // tính theo byte — dùng `Buffer.byteLength` mới đúng đơn vị của trần 64 KB.
    if (Buffer.byteLength(raw) > MAX_BODY_NOP) return c.json({ error: 'qua-lon' }, 413, headerCongKhai)
    let body: { ten?: unknown; email?: unknown; traLoi?: unknown }
    try {
      body = JSON.parse(raw) as typeof body
    } catch {
      return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    }
    if (body === null || typeof body !== 'object') return c.json({ error: 'bad-request' }, 400, headerCongKhai)

    try {
      const row = await db.readPublicLinkBySlug(slug)
      const parsed = row === null ? null : parseDocumentName(row.docName)
      // Cùng 404 cho "không có", "không phải form", "đã thu hồi" — không xác nhận tồn tại.
      if (row === null || parsed === null || row.cheDo !== 'form') return c.json({ error: 'not-found' }, 404, headerCongKhai)
      // F2 — tầng quyền đích danh đứng TRƯỚC gate cây (cùng thứ tự với đường đọc).
      const nguoiGoi = c.get('nguoiGoi') ?? null
      const qd = await quyetDinhNguoiXem(db, row, nguoiGoi)
      if (qd === 'can-dang-nhap') return c.json({ error: 'can-dang-nhap' }, 401, headerCongKhai)
      if (qd === 'khong-duoc-moi') return c.json({ error: 'khong-duoc-moi', email: nguoiGoi?.email ?? null }, 403, headerCongKhai)
      // Đường GHI hỏi cùng một quyết định quyền với đường ĐỌC (`quyetDinhDocTrang`
      // là nhánh quyền DUY NHẤT): trang form vào thùng rác thì `/api/public/doc`
      // đã 404, nhưng bot giữ sẵn blockId vẫn POST được tới khi đầy trần —
      // khôi phục trang là thấy cả đống phản hồi lạ. Cây rỗng (workspace chưa
      // đồng bộ) là "không biết", vẫn nhận — cùng ngoại lệ với đường đọc.
      const rootPageId = parsed.doc.replace(/^page:/, '')
      const cay = await docCay(db, `${parsed.owner}/workspace`)
      if (quyetDinhDocTrang(cay, rootPageId, rootPageId) === 'tu-choi') return c.json({ error: 'not-found' }, 404, headerCongKhai)
      if (row.dongNhan) return c.json({ error: 'da-dong', message: 'This form is no longer accepting responses.' }, 409, headerCongKhai)

      // `lamSachChuoi` cho MỌI chuỗi vào DB, không chỉ `traLoi`: cột `text` cũng
      // từ chối NUL, và tên gửi kèm được lưu cả khi form ẩn danh.
      // Gỡ NUL/surrogate TRƯỚC `trim`: `'a@b.vn \u0000'` mà trim trước thì còn
      // khoảng trắng đuôi → EMAIL_RE fail → `thieu-danh-tinh` khó hiểu.
      // dich_danh: danh tính là của SSO — KHÔNG lưu tự khai, không đòi yeuCauDanhTinh (đã có danh tính).
      // cong_khai (kể cả khi có Bearer): giữ nguyên: tự khai, nhiều lần như khách. Vẫn ghi thêm `nguoiDungId`
      // để `daNop`/nút Sao chép nhận ra chủ nhân, NHƯNG `phamViLucNop` snapshot ở nhánh này luôn là 'cong_khai' nên
      // panel/CSV KHÔNG BAO GIỜ ghi "(xác minh)" cho nó (email vẫn tự khai; xem PanelPhanHoi.tsx).
      // Biến RIÊNG (không phải cờ boolean) để TS thu hẹp được null của `nguoiGoi` ở các dòng dưới.
      const nguoiNop = row.phamVi === 'dich_danh' ? nguoiGoi : null
      const ten = nguoiNop !== null ? '' : typeof body.ten === 'string' ? lamSachChuoi(body.ten).trim().slice(0, MAX_TEN) : ''
      const email = nguoiNop !== null ? (nguoiNop.email ?? '') : typeof body.email === 'string' ? lamSachChuoi(body.email).trim().slice(0, MAX_EMAIL) : ''
      if (nguoiNop === null && row.yeuCauDanhTinh && (ten === '' || !EMAIL_RE.test(email))) {
        return c.json({ error: 'thieu-danh-tinh', message: 'This form requires a valid name and email.' }, 400, headerCongKhai)
      }

      const bytes = await db.fetchDocument(row.docName)
      if (bytes === null) return c.json({ error: 'chua-dong-bo' }, 404, headerCongKhai)
      const cauHoi = trichCauHoiTuBytes(bytes)
      const kq = kiemTraLoi(cauHoi, body.traLoi)
      if (!kq.ok) {
        // `thieu-bat-buoc` kèm ĐỦ danh sách câu thiếu (`blockIds`); `blockId` giữ cho client cũ.
        return kq.ma === 'thieu-bat-buoc'
          ? c.json({ error: kq.ma, blockId: kq.blockId, blockIds: kq.blockIds }, 400, headerCongKhai)
          : c.json({ error: kq.ma, blockId: kq.blockId }, 400, headerCongKhai)
      }

      // Kiểm da-nop TRƯỚC trần: người đã nộp phải nghe "bạn đã nộp", không phải "form đầy". Unique index vẫn là chốt thật (đua hai tab → catch 23505 bên dưới).
      if (nguoiNop !== null && (await db.daNop(row.docName, nguoiNop.id))) {
        return c.json(DA_NOP, 409, headerCongKhai)
      }

      // Tiền kiểm rẻ (một count, không khoá) cho ca thường; chốt THẬT là
      // `tranMoiForm` truyền xuống INSERT — đếm + ghi trong một transaction có
      // advisory lock theo form, N lượt song song không vượt được.
      const loiTran = await kiemTranPhanHoi(db, deps.tran, row.docName)
      if (loiTran !== null) return c.json({ error: 'qua-tran', message: loiTran }, 429, headerCongKhai)

      const id = randomUUID()
      let daGhi: boolean
      try {
        daGhi = await db.insertPhanHoi({
          id,
          docName: row.docName,
          owner: parsed.owner,
          ten: ten === '' ? null : ten,
          email: email === '' ? null : email,
          cauHoi,
          traLoi: kq.traLoi,
          nguoiDungId: nguoiGoi?.id ?? null,
          phamViLucNop: row.phamVi,
          tranMoiForm: deps.tran.phanHoiMoiForm,
        })
      } catch (error) {
        // Đua hai tab lọt qua `daNop` ở trên — DB là chốt cuối. Hẹp đúng index
        // một-lần: 23505 của constraint khác (khoá chính `id`,
        // index thêm sau) không phải "đã nộp" — rơi xuống 503 như mọi lỗi lạ.
        const pg = error as { code?: unknown; constraint?: unknown }
        if (pg.code === '23505' && pg.constraint === 'form_phan_hoi_mot_lan_idx') return c.json(DA_NOP, 409, headerCongKhai)
        throw error
      }
      if (!daGhi) {
        // Lượt lấp đầy form có thể là tab kia của CHÍNH người này: trần cứng
        // đứng trước unique index nên 23505 không có cơ hội — hỏi lại để giữ
        // thứ tự da-nop > qua-tran.
        if (nguoiNop !== null && (await db.daNop(row.docName, nguoiNop.id))) {
          return c.json(DA_NOP, 409, headerCongKhai)
        }
        return c.json({ error: 'qua-tran', message: thongDiepTranPhanHoi() }, 429, headerCongKhai)
      }
      return c.json({ id }, 201, headerCongKhai)
    } catch (error) {
      console.error('[form] Không nhận được phản hồi.', { slug }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  /** docName của CHÍNH chủ — ghép từ token, client không gửi owner. */
  const docNameCuaToi = (username: string, pageId: string): string | null => {
    const docName = `${username}/page:${pageId}`
    return parseDocumentName(docName) === null ? null : docName
  }

  /** Badge sidebar/modal (F4): số phản hồi có `nop_luc` > mốc đã xem, theo pageId. */
  app.get('/api/form/chua-xem', async (c) => {
    const owner = c.get('username')
    try {
      const rows = await db.demChuaXem(owner)
      const ra: Record<string, number> = {}
      for (const r of rows) ra[r.docName.replace(/^[^/]*\/page:/, '')] = r.so
      return c.json(ra, 200, headerCongKhai)
    } catch (error) {
      console.error('[form] Không đếm được phản hồi chưa xem.', { owner }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  app.patch('/api/form/:pageId/da-xem', async (c) => {
    const owner = c.get('username')
    const docName = docNameCuaToi(owner, c.req.param('pageId'))
    if (docName === null) return c.json({ error: 'bad-request' }, 400)
    try {
      await db.danhDauDaXem(owner, docName)
      return c.body(null, 204, headerCongKhai)
    } catch (error) {
      console.error('[form] Không đánh dấu đã xem được.', { docName }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  app.get('/api/form/:pageId/phan-hoi', async (c) => {
    const owner = c.get('username')
    const docName = docNameCuaToi(owner, c.req.param('pageId'))
    if (docName === null) return c.json({ error: 'bad-request' }, 400)
    const id = c.req.query('id')
    try {
      if (id !== undefined) {
        const r = await db.readPhanHoi(owner, docName, id)
        return r === null ? c.json({ error: 'not-found' }, 404) : c.json(r, 200, headerCongKhai)
      }
      // Danh sách mang tên/email — cùng `no-store` như route nộp, không cache
      // trên trình duyệt/proxy trung gian. `tong` là số thật để panel biết còn
      // bao nhiêu chưa lấy; phân trang bằng cursor `sau`, không phải offset.
      const gioiHanTho = Number.parseInt(c.req.query('gioiHan') ?? '', 10)
      const gioiHan = Number.isFinite(gioiHanTho) ? Math.min(GIOI_HAN_PHAN_HOI_TOI_DA, Math.max(1, gioiHanTho)) : GIOI_HAN_PHAN_HOI_MAC_DINH
      const sauTho = c.req.query('sau')
      const sau = sauTho === undefined ? null : giaiMaCursor(sauTho)
      if (sauTho !== undefined && sau === null) return c.json({ error: 'cursor-hong' }, 400, headerCongKhai)
      const tuyChon = { gioiHan, sau }
      const [trang, tong] = await Promise.all([
        c.req.query('chiTiet') === '1' ? db.listPhanHoiChiTiet(owner, docName, tuyChon) : db.listPhanHoi(owner, docName, tuyChon),
        db.demPhanHoi(docName),
      ])
      return c.json({ phanHoi: trang.phanHoi, tong, tiep: trang.tiep === null ? null : maHoaCursor(trang.tiep) }, 200, headerCongKhai)
    } catch (error) {
      // Không bọc thì DB blip thành 500 text/plain của Hono, mất `no-store`.
      console.error('[form] Không đọc được phản hồi.', { docName }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  /**
   * Xoá vĩnh viễn trang ở Thùng rác (client) dọn phản hồi theo lô — không có
   * bước này thì `form_phan_hoi` nằm lại tới orphan GC (≥30 ngày) và
   * `GET /api/form` vẫn trả dòng "chỉ còn phản hồi" cho một trang đã biến mất
   * khỏi mọi màn hình. Một request cho cả cây bị xoá thay vì N lần DELETE.
   */
  app.post('/api/form/xoa-phan-hoi', async (c) => {
    const owner = c.get('username')
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    }
    const pageIds = (body as { pageIds?: unknown } | null)?.pageIds
    if (!Array.isArray(pageIds) || pageIds.length > TRAN_XOA_PHAN_HOI) return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    const docNames: string[] = []
    for (const id of pageIds) {
      const docName = typeof id === 'string' ? docNameCuaToi(owner, id) : null
      if (docName === null) return c.json({ error: 'bad-request' }, 400, headerCongKhai)
      docNames.push(docName)
    }
    try {
      const daXoa = docNames.length === 0 ? 0 : await db.xoaPhanHoiCuaDocs(owner, docNames)
      return c.json({ daXoa }, 200, headerCongKhai)
    } catch (error) {
      console.error('[form] Không xoá được phản hồi theo lô.', { owner, soTrang: docNames.length }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  app.delete('/api/form/:pageId/phan-hoi/:id', async (c) => {
    const owner = c.get('username')
    const docName = docNameCuaToi(owner, c.req.param('pageId'))
    if (docName === null) return c.json({ error: 'bad-request' }, 400)
    try {
      const ok = await db.deletePhanHoi(owner, docName, c.req.param('id'))
      return ok ? c.body(null, 204, headerCongKhai) : c.json({ error: 'not-found' }, 404)
    } catch (error) {
      console.error('[form] Không xoá được phản hồi.', { docName }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  /** Cấu hình Telegram theo USER (F4). Bearer; chat_id là dữ liệu riêng của chủ. */
  app.get('/api/thong-bao/telegram', async (c) => {
    const owner = c.get('username')
    try {
      return c.json({ chatId: await db.docTelegramChatId(owner), botSanSang: deps.telegram !== null }, 200, headerCongKhai)
    } catch (error) {
      console.error('[thong-bao] Không đọc được cấu hình Telegram.', { owner }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  app.put('/api/thong-bao/telegram', async (c) => {
    const owner = c.get('username')
    let body: { chatId?: unknown }
    try {
      body = (await c.req.json()) as typeof body
    } catch {
      return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    let chatId: string | null
    // Vắng trường ≠ null: chỉ `null` hoặc chuỗi rỗng mới là "gỡ" tường minh.
    if (!('chatId' in body)) return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    if (body.chatId === null) chatId = null
    else if (typeof body.chatId === 'string') {
      const s = body.chatId.trim()
      if (s === '') chatId = null
      else if (CHAT_ID_RE.test(s)) chatId = s
      else return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    } else return c.json({ error: 'bad-request' }, 400, headerCongKhai)
    try {
      await db.luuTelegramChatId(owner, chatId)
      return c.body(null, 204, headerCongKhai)
    } catch (error) {
      console.error('[thong-bao] Không lưu được chat_id.', { owner }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  app.post('/api/thong-bao/telegram/thu', async (c) => {
    if (deps.telegram === null) return c.json({ error: 'bot-chua-cau-hinh' }, 503, headerCongKhai)
    const owner = c.get('username')
    let chatId: string | null
    try {
      chatId = await db.docTelegramChatId(owner)
    } catch (error) {
      console.error('[thong-bao] Không đọc được chat_id.', { owner }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
    if (chatId === null) return c.json({ error: 'chua-co-chat-id' }, 400, headerCongKhai)
    // Không chuyển tiếp mô tả lỗi Telegram/undici về client (có thể chứa URL kèm token).
    const kq = await deps.telegram.guiTin(chatId, tinThu(deps.lang))
    return kq.ok ? c.json({ ok: true }, 200, headerCongKhai) : c.json({ error: 'telegram' }, 502, headerCongKhai)
  })
}
