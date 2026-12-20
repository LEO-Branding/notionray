import type { Hono, MiddlewareHandler } from 'hono'
import { parseDocumentName } from './collab.js'
import type { Db, PhamVi, PublicLinkRow } from './db.js'
import type { Env, NguoiGoi } from './env.js'
import { headerCongKhai } from './headerCongKhai.js'
import { verifyKeyDb } from './keyAuth.js'
import { quyetDinhDocTrang } from './publicTree.js'
import { docCay } from './publicTreeCache.js'

/** Số email tối đa một link được mời. */
export const TRAN_MOI = 200
export const MAX_EMAIL = 254
/** Dạng email tối thiểu — dùng CHUNG với route nộp form (F1): chỉ chặn rác hiển nhiên. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Chuẩn hoá DUY NHẤT cho cả chiều ghi (`datDanhSachMoi`) lẫn chiều đọc (`quyetDinhNguoiXem`). */
export function chuanHoaEmail(e: string): string {
  return e.trim().toLowerCase()
}

/** Guard cho giá trị `phamVi` từ body PATCH — một nơi cho cả server. */
export const laPhamVi = (v: unknown): v is PhamVi => v === 'cong_khai' || v === 'dich_danh'

export type QuyetDinhNguoiXem = 'cho-phep' | 'can-dang-nhap' | 'khong-duoc-moi'

/**
 * Tầng quyền ĐẦU TIÊN của mọi route đọc/nộp theo link — đứng TRƯỚC
 * `quyetDinhDocTrang` (cây/thùng rác), không thay thế nó. `cong_khai` trả
 * `cho-phep` vô điều kiện nên hành vi cũ không đổi một byte.
 *
 * Chủ link luôn `cho-phep` (không phải tự mời mình). Email so sau `chuanHoaEmail`
 * ở CẢ hai vế: claim SSO có thể viết hoa, DB luôn lưu thường.
 */
export async function quyetDinhNguoiXem(
  db: Pick<Db, 'duocMoi'>,
  link: PublicLinkRow,
  nguoiGoi: NguoiGoi,
): Promise<QuyetDinhNguoiXem> {
  if (link.phamVi === 'cong_khai') return 'cho-phep'
  if (nguoiGoi === null) return 'can-dang-nhap'
  if (parseDocumentName(link.docName)?.owner === nguoiGoi.id) return 'cho-phep'
  if (nguoiGoi.email !== null && (await db.duocMoi(link.docName, chuanHoaEmail(nguoiGoi.email)))) return 'cho-phep'
  return 'khong-duoc-moi'
}

/**
 * Bearer TUỲ CHỌN cho route công khai. Không header → `nguoiGoi = null`, đi
 * tiếp như khách. Có header → xác minh y như `bearer`; key sai → 401 ngay,
 * KHÔNG rơi xuống khách vãng lai — nếu không, một key hỏng vẫn đọc được trang
 * công khai và người dùng tưởng mình đang đăng nhập. `email` đọc từ
 * `nguoi_dung` theo `user.id` trong key (một query/request); key namespace cũ
 * không có hàng → `email: null` (vẫn là Bearer hợp lệ, chỉ không mời được).
 */
export function taoKeyAuthTuyChon(db: Db): MiddlewareHandler<Env> {
  return async (c, next) => {
    const header = c.req.header('Authorization') ?? ''
    if (header === '') {
      c.set('nguoiGoi', null)
      await next()
      return
    }
    const username = header.startsWith('Bearer ') ? await verifyKeyDb(db, header.slice('Bearer '.length)) : null
    if (username === null) return c.json({ error: 'unauthorized' }, 401, headerCongKhai)
    const nd = await db.docNguoiDung(username)
    c.set('nguoiGoi', { id: username, email: nd?.email ?? null })
    await next()
  }
}

/**
 * Hai route mới của F2 ngoài nhóm link: "Được chia sẻ với tôi" (mọi user có
 * key) và danh bạ user đã đăng nhập (chỉ admin — nuôi droplist mời).
 */
export function registerChiaSeRoutes(
  app: Hono<Env>,
  deps: {
    db: Pick<Db, 'docNguoiDung' | 'listChiaSeVoiToi' | 'listNguoiDung' | 'fetchDocument' | 'fetchDocumentUpdatedAt'>
    bearer: MiddlewareHandler<Env>
    chiAdmin: MiddlewareHandler<Env>
  },
): void {
  app.use('/api/chia-se/*', deps.bearer)
  app.get('/api/chia-se/voi-toi', async (c) => {
    try {
      const nd = await deps.db.docNguoiDung(c.get('username'))
      // Không có email (key namespace cũ) thì không ai mời được → rỗng, không
      // lỗi; `khongCoEmail` để UI nói đúng "tài khoản này không mời được" thay
      // vì "chưa ai chia sẻ".
      const rows = nd === null ? [] : await deps.db.listChiaSeVoiToi(chuanHoaEmail(nd.email))
      // `listChiaSeVoiToi` chỉ JOIN `public_links`; gốc đã vào thùng rác của chủ
      // vẫn có hàng nhưng bấm Mở là 404 (`quyetDinhDocTrang`). Hỏi CÙNG hàm quyết
      // định với đường đọc, theo cây của từng chủ (`docCay` cache theo
      // `updated_at`; tra mỗi chủ MỘT lần, tuần tự, để không decode một workspace
      // hai lượt trước khi cache kịp có) — cây rỗng là "không biết", vẫn liệt kê
      const cayTheoChu = new Map<string, Awaited<ReturnType<typeof docCay>>>()
      const conSong: boolean[] = []
      for (const r of rows) {
        const parsed = parseDocumentName(r.docName)
        if (parsed === null) { conSong.push(false); continue }
        let cay = cayTheoChu.get(parsed.owner)
        if (cay === undefined) {
          cay = await docCay(deps.db, `${parsed.owner}/workspace`)
          cayTheoChu.set(parsed.owner, cay)
        }
        const pageId = parsed.doc.replace(/^page:/, '')
        conSong.push(quyetDinhDocTrang(cay, pageId, pageId) !== 'tu-choi')
      }
      return c.json({
        items: rows.filter((_, i) => conSong[i]).map((r) => ({
          slug: r.slug,
          pageId: r.docName.replace(/^[^/]*\/page:/, ''),
          title: r.title,
          icon: r.icon,
          cheDo: r.cheDo,
          chuEmail: r.chuEmail,
        })),
        khongCoEmail: nd === null,
      }, 200, headerCongKhai)
    } catch (error) {
      console.error('[chia-se] Không đọc được danh sách được chia sẻ.', error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })

  app.use('/api/nguoi-dung', deps.bearer)
  app.use('/api/nguoi-dung', deps.chiAdmin)
  app.get('/api/nguoi-dung', async (c) => {
    try {
      return c.json({ items: await deps.db.listNguoiDung() }, 200, headerCongKhai)
    } catch (error) {
      console.error('[chia-se] Không đọc được danh sách người dùng.', error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  })
}
