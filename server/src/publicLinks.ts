import { randomBytes } from 'node:crypto'
import type { Context, Hono, MiddlewareHandler } from 'hono'
import * as Y from 'yjs'
import { parseDocumentName } from './collab.js'
import { slugify } from './slugify.js'
import type { TranNguoiDung } from './config.js'
import type { CauHinhLinkPatch, CheDoLink, Db, PhamVi, PublicLinkRow } from './db.js'
import type { Env, NguoiGoi } from './env.js'
import { headerCongKhai } from './headerCongKhai.js'
import { chuanHoaEmail, EMAIL_RE, laPhamVi, MAX_EMAIL, quyetDinhNguoiXem, TRAN_MOI } from './chiaSeDichDanh.js'
import {
  conTrucTiep,
  pageIdTrongDoc,
  quyetDinhDocTrang,
  tapBiCat,
  trongCayCongKhai,
  type PageNode,
} from './publicTree.js'
import { docCay } from './publicTreeCache.js'
import { kiemTran } from './tran.js'

export const MAX_TITLE_LEN = 200
export const MAX_ICON_LEN = 16
/** Số lần thử slug trước khi bỏ cuộc. Mỗi lần thêm 4 hex = 65536 khả năng. */
const MAX_SLUG_TRIES = 5

/** Hậu tố hex: [0-9a-f] chắc chắn hợp lệ trong slug (base64url có `-`/`_`). */
const hauTo = (): string => randomBytes(2).toString('hex')

const catChuoi = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v !== '' ? v.slice(0, max) : null

const laCheDo = (v: unknown): v is CheDoLink => v === 'trang' || v === 'form'

/**
 * Route quản lý link công khai. Tách khỏi app.ts theo đúng tiền lệ files.ts —
 * app.ts đã gánh 3 nhóm route, và test file này chỉ cần fake Db + bearer.
 *
 * TIỀN TỐ `/link/` LÀ CÓ CHỦ ĐÍCH: nó là chuỗi CỐ ĐỊNH nên
 * `app.use('/api/public/link/*', bearer)` không bao giờ nhập nhằng với slug.
 * Nếu đặt PATCH/DELETE ở `/api/public/:slug` thì không có cách nào viết một
 * matcher middleware vừa phủ hết chúng vừa chừa `/api/public/doc/:slug` ra.
 */
export function registerPublicLinkRoutes(
  app: Hono<Env>,
  deps: { db: Db; bearer: MiddlewareHandler<Env>; tran: TranNguoiDung; keyAuthTuyChon: MiddlewareHandler<Env> },
): void {
  const { db } = deps
  // Khớp ĐÚNG path (không wildcard) — cùng cơ chế app.use('/api/state', bearer)
  app.use('/api/public', deps.bearer)
  app.use('/api/public/link/*', deps.bearer)
  app.use('/api/public/doc/*', deps.keyAuthTuyChon)

  app.get('/api/public', async (c) => {
    const rows = await db.listPublicLinks(c.get('username'))
    return c.json({
      links: rows.map((r) => ({
        // Tách pageId ở SERVER: client không phải biết quy ước '<owner>/page:<id>'
        pageId: r.docName.replace(/^[^/]*\/page:/, ''),
        slug: r.slug,
        title: r.title,
        icon: r.icon,
        createdAt: r.createdAt,
        cheDo: r.cheDo,
        yeuCauDanhTinh: r.yeuCauDanhTinh,
        dongNhan: r.dongNhan,
        // F2: app phân biệt cây riêng với cây công khai —
        // badge, dialog kéo-thả, và cắt nhánh cùng luật với server.
        phamVi: r.phamVi,
      })),
    })
  })

  app.post('/api/public', async (c) => {
    const owner = c.get('username')
    let body: { pageId?: unknown; title?: unknown; icon?: unknown; cheDo?: unknown; phamVi?: unknown }
    try {
      body = (await c.req.json()) as typeof body
    } catch {
      return c.json({ error: 'bad-request' }, 400)
    }
    if (typeof body.pageId !== 'string') return c.json({ error: 'bad-request' }, 400)
    // Ghép ở SERVER từ username của token: client KHÔNG BAO GIỜ gửi docName lên,
    // nên không có đường nào công khai trang của người khác.
    const docName = `${owner}/page:${body.pageId}`
    if (parseDocumentName(docName) === null) return c.json({ error: 'bad-request' }, 400)
    if (body.cheDo !== undefined && !laCheDo(body.cheDo)) return c.json({ error: 'bad-request' }, 400)
    const cheDo: CheDoLink = laCheDo(body.cheDo) ? body.cheDo : 'trang'
    // F2: nhận `phamVi` ngay lúc tạo để link đích danh không
    // có cửa sổ "đang công khai" giữa POST và PATCH. Cùng guard với PATCH.
    if (body.phamVi !== undefined && !laPhamVi(body.phamVi)) return c.json({ error: 'bad-request' }, 400)
    const phamVi: PhamVi = laPhamVi(body.phamVi) ? body.phamVi : 'cong_khai'

    const daCo = await db.readPublicLinkByDoc(docName)
    // `cheDo`/`phamVi` gửi kèm ở đây KHÔNG được âm thầm đổi link đang sống —
    // client muốn đổi thì đi qua PATCH riêng (`updatePublicLinkCauHinh`). Trả
    // giá trị THẬT SỰ của hàng đang có, không phải giá trị vừa gửi lên.
    if (daCo !== null) return c.json({ slug: daCo.slug, url: `/p/${daCo.slug}`, cheDo: daCo.cheDo, phamVi: daCo.phamVi })

    const loiTran = await kiemTran(db, deps.tran, owner, 'linkCongKhai')
    if (loiTran !== null) {
      return c.json({ error: 'quota-exceeded', message: loiTran.message, loai: 'link', tran: loiTran.gioiHan }, 409)
    }

    const title = catChuoi(body.title, MAX_TITLE_LEN) ?? ''
    const icon = catChuoi(body.icon, MAX_ICON_LEN)
    const base = slugify(title)
    for (let i = 0; i < MAX_SLUG_TRIES; i += 1) {
      const slug = i === 0 ? base : `${base}-${hauTo()}`
      if (await db.insertPublicLink(slug, docName, owner, title, icon, cheDo, phamVi)) {
        return c.json({ slug, url: `/p/${slug}`, cheDo, phamVi })
      }
      // false có thể là đụng slug HOẶC đụng doc_name (tab khác vừa công khai
      // cùng trang). Phân biệt bằng một lần đọc lại: có link cho doc này rồi
      // thì trả nó ra, đúng ngữ nghĩa idempotent ở trên.
      const vuaCo = await db.readPublicLinkByDoc(docName)
      if (vuaCo !== null) return c.json({ slug: vuaCo.slug, url: `/p/${vuaCo.slug}`, cheDo: vuaCo.cheDo, phamVi: vuaCo.phamVi })
    }
    console.error(`[public] Không sinh nổi slug duy nhất cho ${docName} sau ${MAX_SLUG_TRIES} lần.`)
    return c.json({ error: 'slug-conflict', message: 'Could not create the public link — try renaming the page.' }, 500)
  })

  app.patch('/api/public/link/:slug', async (c) => {
    let body: { title?: unknown; icon?: unknown; cheDo?: unknown; yeuCauDanhTinh?: unknown; dongNhan?: unknown; thongBao?: unknown; phamVi?: unknown }
    try {
      body = (await c.req.json()) as typeof body
    } catch {
      return c.json({ error: 'bad-request' }, 400)
    }
    if (body === null || typeof body !== 'object') return c.json({ error: 'bad-request' }, 400)
    const slug = c.req.param('slug')
    const owner = c.get('username')
    // Ba trường F1: chỉ cập nhật trường CÓ MẶT, sai kiểu là 400 chứ không âm thầm bỏ.
    const patch: CauHinhLinkPatch = {}
    if ('cheDo' in body) {
      if (!laCheDo(body.cheDo)) return c.json({ error: 'bad-request' }, 400)
      patch.cheDo = body.cheDo
    }
    if ('yeuCauDanhTinh' in body) {
      if (typeof body.yeuCauDanhTinh !== 'boolean') return c.json({ error: 'bad-request' }, 400)
      patch.yeuCauDanhTinh = body.yeuCauDanhTinh
    }
    if ('dongNhan' in body) {
      if (typeof body.dongNhan !== 'boolean') return c.json({ error: 'bad-request' }, 400)
      patch.dongNhan = body.dongNhan
    }
    if ('thongBao' in body) {
      if (typeof body.thongBao !== 'boolean') return c.json({ error: 'bad-request' }, 400)
      patch.thongBao = body.thongBao
    }
    if ('phamVi' in body) {
      if (!laPhamVi(body.phamVi)) return c.json({ error: 'bad-request' }, 400)
      patch.phamVi = body.phamVi
    }
    // title/icon: GIỮ hành vi cũ (ghi đè khi có mặt) — chỉ đặt `meta` khi client
    // thật sự gửi một trong hai, để PATCH cấu hình form không xoá title. Cùng
    // một lời gọi với cấu hình → một UPDATE, không có cửa sổ nửa vời.
    if ('title' in body || 'icon' in body) {
      patch.meta = { title: catChuoi(body.title, MAX_TITLE_LEN) ?? '', icon: catChuoi(body.icon, MAX_ICON_LEN) }
    }
    const ok = await db.updatePublicLinkCauHinh(slug, owner, patch)
    // 404 chứ không 403: 403 xác nhận slug này tồn tại của người khác.
    return ok ? c.json({ ok: true }) : c.json({ error: 'not-found' }, 404)
  })

  /** Cấu hình một link của CHÍNH MÌNH — SharePopover nạp khi mở. */
  app.get('/api/public/link/:slug', async (c) => {
    const row = await db.readPublicLinkBySlug(c.req.param('slug'))
    const parsed = row === null ? null : parseDocumentName(row.docName)
    if (row === null || parsed === null || parsed.owner !== c.get('username')) return c.json({ error: 'not-found' }, 404)
    return c.json({
      slug: row.slug,
      pageId: parsed.doc.replace(/^page:/, ''),
      title: row.title,
      icon: row.icon,
      cheDo: row.cheDo,
      yeuCauDanhTinh: row.yeuCauDanhTinh,
      dongNhan: row.dongNhan,
      thongBao: row.thongBao,
      phamVi: row.phamVi,
      soPhanHoi: await db.demPhanHoi(row.docName),
    })
  })

  app.delete('/api/public/link/:slug', async (c) => {
    const ok = await db.deletePublicLink(c.req.param('slug'), c.get('username'))
    return ok ? c.json({ ok: true }) : c.json({ error: 'not-found' }, 404)
  })

  /** Link của CHÍNH MÌNH theo slug, null nếu không có/không phải của mình — cùng 404 cho cả hai (khuôn GET link). */
  async function linkCuaToi(slug: string, username: string): Promise<PublicLinkRow | null> {
    const row = await db.readPublicLinkBySlug(slug)
    const parsed = row === null ? null : parseDocumentName(row.docName)
    return row === null || parsed === null || parsed.owner !== username ? null : row
  }

  app.get('/api/public/link/:slug/moi', async (c) => {
    const row = await linkCuaToi(c.req.param('slug'), c.get('username'))
    if (row === null) return c.json({ error: 'not-found' }, 404)
    return c.json({ emails: await db.docDanhSachMoi(row.docName) }, 200, headerCongKhai)
  })

  /**
   * Thay CẢ danh sách (LWW cả mảng, cùng khuôn `setNhan` — hai tab sửa cùng lúc
   * mất một email là chấp nhận: một chủ, hiếm). Kiểm hết TRƯỚC khi ghi: một
   * phần tử sai là từ chối cả lượt, không ghi một nửa.
   */
  app.put('/api/public/link/:slug/moi', async (c) => {
    // Kiểm CHỦ trước, kiểm body sau: người không phải chủ luôn nhận 404, không
    // được nhìn thấy 400 qua-tran/bad-request (cùng nếp "404 cho mọi ca không
    // phải của mình" của GET/PATCH link).
    const row = await linkCuaToi(c.req.param('slug'), c.get('username'))
    if (row === null) return c.json({ error: 'not-found' }, 404)
    let body: { emails?: unknown }
    try {
      body = (await c.req.json()) as typeof body
    } catch {
      return c.json({ error: 'bad-request' }, 400)
    }
    if (body === null || typeof body !== 'object' || !Array.isArray(body.emails)) return c.json({ error: 'bad-request' }, 400)
    if (body.emails.length > TRAN_MOI) return c.json({ error: 'qua-tran', tran: TRAN_MOI }, 400)
    const emails: string[] = []
    for (const tho of body.emails) {
      if (typeof tho !== 'string') return c.json({ error: 'bad-request' }, 400)
      const e = chuanHoaEmail(tho)
      if (e.length > MAX_EMAIL || !EMAIL_RE.test(e)) return c.json({ error: 'bad-request', email: tho }, 400)
      if (!emails.includes(e)) emails.push(e)
    }
    await db.datDanhSachMoi(row.docName, emails)
    return c.body(null, 204)
  })

  /**
   * Hợp đồng thân response của hai route đọc công khai.
   *
   * Khai tường minh thay vì `unknown`: đây là object đi ra một route KHÔNG auth,
   * và mọi field trong nó vừa được gate qua `trongCayCongKhai`/`gocSong`. Với
   * `unknown`, một field thừa lỡ tay thêm vào (debug tạm, hoặc spread nguyên
   * `PageNode` thay vì chọn field) compile sạch — không cảnh báo nào.
   *
   * `src/public/PublicPage.tsx` khai lại `DocBody` độc lập, CỐ Ý (giữ entry
   * công khai nhỏ). Hai type đó phải khớp tay — đổi ở đây thì đổi cả bên kia.
   */
  interface PublicDocBody {
    title: string
    icon: string | null
    dataBase64: string
    pageId: string
    rootPageId: string
    rootTitle: string
    children: { id: string; title: string; icon: string | null }[]
    links: Record<string, { title: string; icon: string | null; href: string | null }>
    /** Kiểu trình bày của CẢ cây link, lấy từ trang gốc. */
    layout: 'note' | 'doc'
    /** Màu chủ đạo đã kiểm dạng, null = dùng mặc định phía client. */
    accent: string | null
    /** Luật tô màu bảng của TRANG ĐANG XEM (khác `layout`, vốn lấy từ trang gốc). */
    cauHinhCot: string | null
    /** F1: 'form' = trang phát hành làm form — client ẩn điều hướng cây con. */
    cheDo: CheDoLink
    /**
     * `false` khi route nộp sẽ BỎ QUA tự khai (`dich_danh` + có Bearer — kể cả
     * chủ dùng key namespace cũ không có email), dù hàng link
     * bật cờ này: đây là "bạn có phải tự khai không", không phải cấu hình của chủ.
     */
    yeuCauDanhTinh: boolean
    dongNhan: boolean
    /** F2: phạm vi link — client dùng để đổi câu chữ, không dùng để gate (gate ở server). */
    phamVi: PhamVi
    /** F2: người gọi là chủ link → client ẩn nút Sao chép. */
    laChu: boolean
    /** F2: CHỈ có nghĩa khi `phamVi === 'dich_danh'` và có Bearer — đã nộp form này rồi. Luôn false với cong_khai (nộp nhiều lần như khách). */
    daNop: boolean
    /** F2: danh tính nộp thật (từ SSO) khi `dich_danh` + có Bearer có email; null → client hiện ô tự khai như cũ. */
    nguoiNop: { email: string } | null
  }

  /**
   * `chua-dong-bo` tách khỏi `not-found` vì hai thứ khác nhau: một bên là "trang
   * này bạn không được đọc / không có", bên kia là "được đọc, nhưng server chưa
   * có bản sao nội dung". Xem chỗ dùng ở `traTrang`.
   */
  type KetQuaTraTrang =
    | { body: PublicDocBody }
    | { loi: 404; ma: 'not-found' | 'chua-dong-bo' }

  /**
   * Trả nội dung MỘT trang đọc được qua `slug`, kèm thông tin đủ để trang công
   * khai điều hướng: con trực tiếp và các `@trang` xuất hiện trong nội dung.
   *
   * `links` CHỈ chứa pageId thật sự có trong nội dung trang đang xem — đó là
   * ranh giới bảo mật của tính năng này: chủ trang chủ động gõ `@` thì tên trang
   * đó ra internet, nhưng không ai dò quét được toàn bộ tiêu đề workspace bằng
   * cách gửi pageId tuỳ ý.
   */
  async function traTrang(
    slug: string,
    row: PublicLinkRow,
    pageId: string,
    nguoiGoi: NguoiGoi,
  ): Promise<KetQuaTraTrang> {
    const parsed = parseDocumentName(row.docName)
    if (parsed === null) return { loi: 404, ma: 'not-found' }
    const { owner } = parsed
    const rootPageId = parsed.doc.replace(/^page:/, '')

    // F1: form CHỈ phát hành trang gốc — mọi pageId khác 404, kể cả khi nó
    // thật sự nằm trong cây. Đặt TRƯỚC mọi lượt tra cây/DB tiếp theo: không
    // trang con nào của một form được phép lộ ra dù chỉ để trả 404 "biết nói".
    if (row.cheDo === 'form' && pageId !== rootPageId) return { loi: 404, ma: 'not-found' }

    // Cây sống trong workspace doc, KHÔNG trong SQL. Đọc mỗi request, không
    // cache theo THỜI GIAN: cache dù 5s là 5s một trang vừa bị kéo ra khỏi cây
    // vẫn đọc được. `docCay` cache theo updated_at nên không có cửa sổ đó.
    const cay = await docCay(db, `${owner}/workspace`)
    // F2: trang có link riêng cắt nhánh cây công khai — tra
    // một lần, dùng cho CẢ quyết định quyền, `children` lẫn mention bên dưới.
    const biCat = tapBiCat(await db.listDocNameLinkRieng(owner), rootPageId)

    // Quyết định quyền: hàm THUẦN dùng chung với route vỏ HTML ở app.ts. Ca
    // gốc-đã-xoá-mềm bị chặn ngay tại đây (nếu để lọt thì trả 200 kèm nguyên nội
    // dung, chỉ `children`/`links` bị chặn — trái với docblock của
    // `trongCayCongKhai` và với bảng "ai được thấy gì" của tính năng).
    if (quyetDinhDocTrang(cay, rootPageId, pageId, biCat) === 'tu-choi') {
      return { loi: 404, ma: 'not-found' }
    }

    const stored = await db.fetchDocument(`${owner}/page:${pageId}`)
    // Tới đây quyền ĐÃ được chứng minh, nên tách mã riêng không lộ thêm gì.
    // Doc riêng của một trang chỉ tồn tại khi trang đó được MỞ ít nhất một lần
    // kể từ khi bật đồng bộ (`openDoc` chỉ chạy cho trang đang active — không
    // có routine sync hàng loạt nào). Ai dùng app cục bộ rồi mới bật sync sẽ có
    // cả loạt trang nằm trong cây mà chưa có hàng `documents`. Gộp ca đó vào
    // 'not-found' là nói dối: client hiện "đã được thu hồi", tức đổ cho chủ
    // trang cắt quyền đúng lúc quyền vẫn còn nguyên.
    if (stored === null) return { loi: 404, ma: 'chua-dong-bo' }

    const node = cay.get(pageId)
    const doc = new Y.Doc()
    try {
      Y.applyUpdate(doc, stored)
      const clean = Y.encodeStateAsUpdate(doc)

      // Trang đang xem có thật sự còn nằm trong cây công khai không — dùng
      // CHUNG cho cả `links` lẫn `children` (trước là hai lời gọi riêng, và
      // `links` không được gate gì cả — xem lịch sử fix bên dưới).
      //
      // Ca gốc-đã-xoá-mềm giờ bị chặn sớm hơn hẳn (404 ngay sau khi dựng cây),
      // nên thứ `gocSong` còn canh là ngoại lệ "trang gốc luôn đọc được" khi
      // KHÔNG TRA ĐƯỢC cây: workspace doc chưa đồng bộ ⇒ cây rỗng ⇒ false ⇒
      // `links`/`children` rỗng. Đúng, vì lúc đó server thật sự không biết
      // trang nào là con của ai — liệt kê bừa mới là lỗi.
      const gocSong = trongCayCongKhai(cay, rootPageId, pageId, biCat)

      const links: Record<string, { title: string; icon: string | null; href: string | null }> = {}
      if (gocSong) {
        // `doc` đã decode ở trên — dùng bản nhận Y.Doc để không decode lần hai.
        // Mention ngoài cây phải tra `public_links` riêng — MỘT round-trip
        // Postgres mỗi id, và số mention KHÔNG có trần (nội dung tự do, gõ được
        // bao nhiêu `@trang` cũng được). Route này không auth (F15 rate limit
        // đếm theo IP, không đếm theo chi phí một request), nên KHÔNG nối đuôi
        // await trong vòng for — N mention là N round-trip Postgres tuần tự
        // trên một request. Gom id ngoài cây lại rồi tra song song.
        const ngoaiCay: { id: string; meta: PageNode }[] = []
        for (const id of pageIdTrongDoc(doc)) {
          const meta = cay.get(id)
          // Không tra được hoặc đã vào thùng rác ⇒ bỏ qua hẳn: client giữ nhánh
          // "Trang riêng tư" cũ, không tiết lộ trang đã xoá.
          if (meta === undefined || meta.deleted) continue
          // Form không lộ cây con — kể cả qua `links`: con trong cây mà nhận
          // href `/p/<slug>/<id>` thì khách bấm vào đúng route đã 404 ở trên.
          // Mention của form đi nhánh ngoài cây: có link RIÊNG thì trỏ sang, không thì null.
          // Trang riêng trong cây bị cắt → đi nhánh ngoài cây: tra link riêng
          // của nó rồi giấu slug (R10), title vẫn hiện như mọi mention ngoài cây.
          if (row.cheDo !== 'form' && trongCayCongKhai(cay, rootPageId, id, biCat)) {
            links[id] = {
              title: meta.title,
              icon: meta.icon,
              href: `/p/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`,
            }
          } else {
            ngoaiCay.push({ id, meta })
          }
        }
        // `allSettled`, KHÔNG `all`: tới đây nội dung bài đã đọc và encode xong,
        // `links` chỉ là tên hiển thị của các `@trang`. Để một lời tra metadata
        // rớt (DB blip, pool cạn — mà chính fan-out này dễ làm cạn) kéo sập cả
        // bài là đặt lớp chứa lỗi quá rộng: phần trang trí giết phần nội dung.
        //
        // Mention rớt phải VẮNG MẶT khỏi `links`, không được ghi `href: null`:
        // `href: null` hiện "Trang chưa được chia sẻ công khai" — khẳng định
        // đúng cái điều vừa không tra được. Vắng mặt thì client rơi về nhánh
        // "Trang riêng tư" sẵn có, đúng nghĩa "không biết".
        const ketTra = await Promise.allSettled(
          ngoaiCay.map(async ({ id }) => db.readPublicLinkByDoc(`${owner}/page:${id}`)),
        )
        ketTra.forEach((kq, i) => {
          const { id, meta } = ngoaiCay[i]
          if (kq.status === 'rejected') {
            console.error(`[public] Không tra được link riêng của trang được nhắc "${id}".`, kq.reason)
            return
          }
          links[id] = {
            title: meta.title,
            icon: meta.icon,
            // F2: link đích danh không lộ slug cho khách — họ không mở được, và slug là thứ duy nhất vỏ HTML còn giữ kín.
            href: kq.value !== null && kq.value.phamVi === 'cong_khai' ? `/p/${encodeURIComponent(kq.value.slug)}` : null,
          }
        })
      }

      return {
        body: {
          // Trang gốc lấy title/icon từ hàng public_links (bản sao chủ trang đã
          // chốt lúc chia sẻ); trang con lấy từ cây vì chúng không có hàng nào.
          title: pageId === rootPageId ? row.title : (node?.title ?? ''),
          icon: pageId === rootPageId ? row.icon : (node?.icon ?? null),
          dataBase64: Buffer.from(clean).toString('base64'),
          pageId,
          rootPageId,
          rootTitle: row.title,
          // Form không lộ cây con: gate ở đầu hàm đã chặn mọi pageId khác gốc,
          // nên `children` của chính trang gốc cũng phải rỗng — không có gì để
          // client điều hướng tiếp.
          children: row.cheDo === 'form'
            ? []
            : gocSong
              ? conTrucTiep(cay, pageId, biCat).map((n) => ({
                  id: n.id,
                  title: n.title,
                  icon: n.icon,
                }))
              : [],
          links,
          // Lấy từ node GỐC, không phải node của trang đang xem: kiểu trình bày
          // là thuộc tính của cái link, không phải của từng trang. Cây rỗng
          // (workspace doc chưa đồng bộ) → mặc định 'note', đúng hành vi cũ.
          layout: cay.get(rootPageId)?.layout ?? 'note',
          accent: cay.get(rootPageId)?.accent ?? null,
          // Khác `layout`/`accent` ở trên: lấy từ node của TRANG ĐANG XEM, không
          // phải trang gốc. Mỗi trang có bảng riêng — áp luật tô màu của trang
          // gốc cho một trang con là tô nhầm màu lên bảng của người khác.
          cauHinhCot: node?.cauHinhCot ?? null,
          cheDo: row.cheDo,
          // Cùng vị từ với `nguoiNop` ở route nộp (formPhanHoi.ts): dich_danh +
          // Bearer ⇒ danh tính là của SSO, tự khai bị vứt.
          yeuCauDanhTinh: row.yeuCauDanhTinh && !(row.phamVi === 'dich_danh' && nguoiGoi !== null),
          dongNhan: row.dongNhan,
          phamVi: row.phamVi,
          laChu: nguoiGoi !== null && nguoiGoi.id === owner,
          daNop: row.phamVi === 'dich_danh' && row.cheDo === 'form' && nguoiGoi !== null
            ? await db.daNop(row.docName, nguoiGoi.id)
            : false,
          nguoiNop: row.phamVi === 'dich_danh' && nguoiGoi !== null && nguoiGoi.email !== null
            ? { email: nguoiGoi.email }
            : null,
        },
      }
    } finally {
      doc.destroy()
    }
  }

  /**
   * Lớp chứa lỗi cho hai route đọc công khai.
   *
   * Không có `app.onError` toàn cục trong server này, nên thiếu chỗ bọc là
   * throw rơi thẳng xuống handler mặc định của Hono: `text/plain` 500 "Internal
   * Server Error", mất cả `Cache-Control: no-store` lẫn `X-Content-Type-Options`.
   * Route vỏ HTML chị em (`/p/:slug/:pageId` ở app.ts) đã bọc từ trước; hai
   * route JSON này thì chưa.
   *
   * Lý do đáng kể nhất không phải header mà là BÁN KÍNH HỎNG: trước nhánh này,
   * một workspace doc hỏng bytes không ảnh hưởng gì tới link công khai; giờ nó
   * nằm trên đường đi của mọi request nên phải suy biến êm.
   */
  async function chuaLoi(
    c: Context<Env>,
    slug: string,
    lam: () => Promise<Response>,
  ): Promise<Response> {
    try {
      return await lam()
    } catch (error) {
      console.error('[public] Không phục vụ được trang công khai.', { slug }, error)
      return c.json({ error: 'unavailable' }, 503, headerCongKhai)
    }
  }

  /**
   * Tầng quyền F2, đứng TRƯỚC `traTrang` (nơi có `quyetDinhDocTrang`). Trả
   * Response khi từ chối, `null` khi được đi tiếp. Mã KHÁC 404 là CỐ Ý: client
   * phải phân biệt "phải đăng nhập" với "không tồn tại"; cái rò duy nhất là
   * "slug này có link đích danh" — chấp nhận (slug ngẫu nhiên).
   */
  async function gateNguoiXem(c: Context<Env>, row: PublicLinkRow): Promise<Response | null> {
    const nguoiGoi = c.get('nguoiGoi') ?? null
    const qd = await quyetDinhNguoiXem(db, row, nguoiGoi)
    if (qd === 'can-dang-nhap') return c.json({ error: 'can-dang-nhap' }, 401, headerCongKhai)
    if (qd === 'khong-duoc-moi') return c.json({ error: 'khong-duoc-moi', email: nguoiGoi?.email ?? null }, 403, headerCongKhai)
    return null
  }

  /**
   * CỐ Ý KHÔNG auth — đây là điểm vào của người xem vãng lai.
   *
   * KHÔNG trả thẳng `documents.data`: Y.Doc mang trong nó lịch sử xoá. Nạp vào
   * một Y.Doc mới rồi encode lại thì `gc` (mặc định bật) thay nội dung của các
   * item đã xoá bằng dấu GC — thứ đã gõ rồi xoá không đi ra ngoài internet.
   * Ràng buộc này được khoá bằng test "KHÔNG rò rỉ nội dung đã xoá".
   */
  app.get('/api/public/doc/:slug', async (c) => {
    const slug = c.req.param('slug')
    return chuaLoi(c, slug, async () => {
      const row = await db.readPublicLinkBySlug(slug)
      // Cùng một 404 cho "chưa từng có" và "đã thu hồi" — không xác nhận sự tồn tại.
      if (row === null) return c.json({ error: 'not-found' }, 404, headerCongKhai)
      const tuChoi = await gateNguoiXem(c, row)
      if (tuChoi !== null) return tuChoi
      const parsed = parseDocumentName(row.docName)
      if (parsed === null) return c.json({ error: 'not-found' }, 404, headerCongKhai)
      const ket = await traTrang(slug, row, parsed.doc.replace(/^page:/, ''), c.get('nguoiGoi') ?? null)
      if ('loi' in ket) return c.json({ error: ket.ma }, 404, headerCongKhai)
      return c.json(ket.body, 200, headerCongKhai)
    })
  })

  /**
   * Trang con/cháu của trang đã chia sẻ. Quyền SUY TỪ CÂY lúc đọc, không có
   * hàng `public_links` riêng cho nó — nên kéo trang ra khỏi cây là mất quyền
   * ngay ở request kế tiếp, không phải chờ đồng bộ gì cả.
   *
   * 404 (không 403) cho trang ngoài cây: 403 xác nhận trang đó tồn tại.
   */
  app.get('/api/public/doc/:slug/:pageId', async (c) => {
    const slug = c.req.param('slug')
    return chuaLoi(c, slug, async () => {
      const row = await db.readPublicLinkBySlug(slug)
      if (row === null) return c.json({ error: 'not-found' }, 404, headerCongKhai)
      const tuChoi = await gateNguoiXem(c, row)
      if (tuChoi !== null) return tuChoi
      // Route JSON 2-segment của link form trả 404 VÔ ĐIỀU KIỆN —
      // kể cả khi pageId trùng chính rootPageId. Khác route 1-segment (luôn
      // đọc được gốc): URL này về hình dạng đã là "trang con", nên form không
      // được có một cửa 200 nào ở đây, dù cửa đó tình cờ trỏ lại chính gốc.
      if (row.cheDo === 'form') return c.json({ error: 'not-found' }, 404, headerCongKhai)
      const ket = await traTrang(slug, row, c.req.param('pageId'), c.get('nguoiGoi') ?? null)
      if ('loi' in ket) return c.json({ error: ket.ma }, 404, headerCongKhai)
      return c.json(ket.body, 200, headerCongKhai)
    })
  })
}
