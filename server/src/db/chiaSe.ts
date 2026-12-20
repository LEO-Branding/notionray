import type pg from 'pg'
import { SO_NGUOI_TRONG_TIN, type Db } from './kieu.js'
import { NOP_LUC_THO_SQL, catTrang, cheDoTuHang, dieuKienTrang, mapPublicLink, phamViLucNopTuHang, rollbackVaNha, type PhanHoiDbRow, type PhanHoiDbRowTrang, type PublicLinkDbRow } from './hang.js'

/**
 * Chờ `pg_advisory_xact_lock` trong `insertPhanHoi` lâu hơn mốc
 * này thì Postgres huỷ statement (lỗi `55P03`) thay vì giữ `client` (và một
 * suất của connection pool) vô thời hạn. Rate-limit 10/phút phía trước
 * (`formPhanHoi.ts`) làm ca tranh chấp thật hiếm, nhưng nếu trần đó được nới
 * sau này, một form bị spam nặng không được rút cạn pool bằng cách xếp hàng
 * vô hạn ở đây — vài giây đủ rộng cho các lượt nộp hợp lệ chờ nhau tuần tự.
 */
const TRAN_KHOA_PHAN_HOI_MS = 5_000

export function taoDbChiaSe(pool: pg.Pool): Pick<
  Db,
  | 'demLinkCongKhai'
  | 'insertPublicLink'
  | 'readPublicLinkBySlug'
  | 'listDocNameLinkRieng'
  | 'readPublicLinkByDoc'
  | 'listPublicLinks'
  | 'listForms'
  | 'updatePublicLinkCauHinh'
  | 'deletePublicLink'
  | 'insertPhanHoi'
  | 'listPhanHoi'
  | 'listPhanHoiChiTiet'
  | 'readPhanHoi'
  | 'deletePhanHoi'
  | 'xoaPhanHoiCuaDocs'
  | 'demPhanHoi'
  | 'docDanhSachMoi'
  | 'datDanhSachMoi'
  | 'duocMoi'
  | 'listChiaSeVoiToi'
  | 'listNguoiDung'
  | 'daNop'
  | 'layThongBaoCho'
  | 'datMocThongBao'
  | 'docTelegramChatId'
  | 'luuTelegramChatId'
  | 'demChuaXem'
  | 'danhDauDaXem'
> {
  return {
    async demLinkCongKhai(owner) {
      const res = await pool.query<{ n: string }>('SELECT count(*) AS n FROM public_links WHERE owner = $1', [owner])
      return Number(res.rows[0].n)
    },
    async insertPublicLink(slug, docName, owner, title, icon, cheDo = 'trang', phamVi = 'cong_khai') {
      // ON CONFLICT KHÔNG nêu tên constraint — để nó bắt CẢ hai unique
      // (slug PK và doc_name UNIQUE). Nêu tên chỉ bắt một, cái còn lại ném
      // lỗi Postgres thô ra ngoài route.
      const res = await pool.query(
        `INSERT INTO public_links (slug, doc_name, owner, title, icon, che_do, pham_vi)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [slug, docName, owner, title, icon, cheDo, phamVi],
      )
      return res.rowCount !== null && res.rowCount > 0
    },
    async readPublicLinkBySlug(slug) {
      const res = await pool.query<PublicLinkDbRow>(
        'SELECT slug, doc_name, title, icon, created_at, che_do, yeu_cau_danh_tinh, dong_nhan, thong_bao, pham_vi FROM public_links WHERE slug = $1',
        [slug],
      )
      return res.rows[0] ? mapPublicLink(res.rows[0]) : null
    },
    async listDocNameLinkRieng(owner) {
      const r = await pool.query<{ doc_name: string }>(
        "SELECT doc_name FROM public_links WHERE owner = $1 AND pham_vi = 'dich_danh'",
        [owner],
      )
      return r.rows.map((x) => x.doc_name)
    },
    async readPublicLinkByDoc(docName) {
      const res = await pool.query<PublicLinkDbRow>(
        'SELECT slug, doc_name, title, icon, created_at, che_do, yeu_cau_danh_tinh, dong_nhan, thong_bao, pham_vi FROM public_links WHERE doc_name = $1',
        [docName],
      )
      return res.rows[0] ? mapPublicLink(res.rows[0]) : null
    },
    async listPublicLinks(owner) {
      const res = await pool.query<PublicLinkDbRow>(
        `SELECT slug, doc_name, title, icon, created_at, che_do, yeu_cau_danh_tinh, dong_nhan, thong_bao, pham_vi FROM public_links
         WHERE owner = $1 ORDER BY created_at`,
        [owner],
      )
      return res.rows.map(mapPublicLink)
    },
    async listForms(owner) {
      // Nhánh 1: link của owner đang là form HOẶC có phản hồi (đổi về 'trang'
      // vẫn hiện để chủ còn cửa xem phản hồi). Nhánh 2: doc có phản hồi mà
      // KHÔNG còn link nào (đã thu hồi). Hai nhánh cùng hình cột để UNION ALL.
      const res = await pool.query<{
        slug: string | null; doc_name: string; title: string; icon: string | null; created_at: Date | null
        che_do: string | null; yeu_cau_danh_tinh: boolean; dong_nhan: boolean; so_phan_hoi: string; thong_bao: boolean
        pham_vi: string | null
      }>(
        `WITH dem AS (SELECT doc_name, count(*) AS n FROM form_phan_hoi WHERE owner = $1 GROUP BY doc_name)
         SELECT pl.slug, pl.doc_name, pl.title, pl.icon, pl.created_at, pl.che_do, pl.yeu_cau_danh_tinh, pl.dong_nhan,
                pl.thong_bao, pl.pham_vi, COALESCE(dem.n, 0)::text AS so_phan_hoi
         FROM public_links pl LEFT JOIN dem ON dem.doc_name = pl.doc_name
         WHERE pl.owner = $1 AND (pl.che_do = 'form' OR dem.n > 0)
         UNION ALL
         SELECT NULL, dem.doc_name, '', NULL, NULL, NULL, false, false, false, 'cong_khai', dem.n::text
         FROM dem WHERE NOT EXISTS (SELECT 1 FROM public_links pl WHERE pl.doc_name = dem.doc_name)
         ORDER BY created_at DESC NULLS LAST, doc_name`,
        [owner],
      )
      return res.rows.map((r) => ({
        slug: r.slug, docName: r.doc_name, title: r.title, icon: r.icon,
        createdAt: r.created_at === null ? null : r.created_at.toISOString(),
        // Cùng luật `mapPublicLink`: giá trị lạ → 'trang'; null giữ null (nhánh 2, link đã thu hồi).
        cheDo: r.che_do === null ? null : cheDoTuHang(r.che_do),
        yeuCauDanhTinh: r.yeu_cau_danh_tinh, dongNhan: r.dong_nhan, soPhanHoi: Number(r.so_phan_hoi),
        thongBao: r.thong_bao,
        // Nhánh 2 là doc đã thu hồi link, không còn gì để gate → coi là cong_khai.
        phamVi: r.pham_vi === 'cong_khai' || r.pham_vi === null ? 'cong_khai' : 'dich_danh',
      }))
    },
    async updatePublicLinkCauHinh(slug, owner, patch) {
      // Dựng SET động theo trường CÓ MẶT: `undefined` nghĩa là "không đụng".
      // `meta` là ngoại lệ có chủ đích: khi có mặt thì ghi đè cả title lẫn icon
      // (hành vi PATCH title/icon từ trước F1), nhưng đi CÙNG câu UPDATE với
      // cấu hình để một PATCH là một transaction.
      const set: string[] = []
      const gia: unknown[] = []
      if (patch.meta !== undefined) {
        gia.push(patch.meta.title, patch.meta.icon)
        set.push(`title = $${gia.length - 1}`, `icon = $${gia.length}`)
      }
      if (patch.cheDo !== undefined) { gia.push(patch.cheDo); set.push(`che_do = $${gia.length}`) }
      if (patch.yeuCauDanhTinh !== undefined) { gia.push(patch.yeuCauDanhTinh); set.push(`yeu_cau_danh_tinh = $${gia.length}`) }
      if (patch.dongNhan !== undefined) { gia.push(patch.dongNhan); set.push(`dong_nhan = $${gia.length}`) }
      if (patch.thongBao !== undefined) {
        gia.push(patch.thongBao)
        set.push(`thong_bao = $${gia.length}`)
        // Bật lại = mốc về hiện tại: phản hồi tới trong lúc tắt
        // không được dồn thành một tin "+n" lúc bật.
        if (patch.thongBao) set.push('thong_bao_gui_luc = now()')
      }
      if (patch.phamVi !== undefined) { gia.push(patch.phamVi); set.push(`pham_vi = $${gia.length}`) }
      if (set.length === 0) {
        const co = await pool.query('SELECT 1 FROM public_links WHERE slug = $1 AND owner = $2', [slug, owner])
        return (co.rowCount ?? 0) > 0
      }
      gia.push(slug, owner)
      const res = await pool.query(
        `UPDATE public_links SET ${set.join(', ')} WHERE slug = $${gia.length - 1} AND owner = $${gia.length}`,
        gia,
      )
      return (res.rowCount ?? 0) > 0
    },
    async deletePublicLink(slug, owner) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const res = await client.query<{ doc_name: string }>(
          'DELETE FROM public_links WHERE slug = $1 AND owner = $2 RETURNING doc_name',
          [slug, owner],
        )
        const docName = res.rows[0]?.doc_name
        if (docName !== undefined) {
          // Thu hồi link = người từng được mời không còn thấy trang trong "Được chia sẻ với tôi".
          await client.query('DELETE FROM chia_se_dich_danh WHERE doc_name = $1', [docName])
          // Mốc đã xem chỉ có nghĩa khi còn phản hồi để đếm; không còn thì hàng
          // này mồ côi vĩnh viễn. Còn phản hồi → giữ, vì dòng
          // `khong-con-form` vẫn hiện trong modal và badge phải đúng.
          await client.query(
            `DELETE FROM form_da_xem WHERE owner = $2 AND doc_name = $1
             AND NOT EXISTS (SELECT 1 FROM form_phan_hoi p WHERE p.owner = $2 AND p.doc_name = $1)`,
            [docName, owner],
          )
        }
        await client.query('COMMIT')
        client.release()
        return docName !== undefined
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async insertPhanHoi(r) {
      // `nop_luc` luôn là now() của SERVER — test cần mốc khác thì sửa sau bằng
      // `_queryForTest` (không để tham số "chỉ test dùng" trên interface production).
      const cot = '(id, doc_name, owner, ten, email, cau_hoi, tra_loi, nop_luc, nguoi_dung_id, pham_vi_luc_nop)'
      const giaTri = '$1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, now(), $8, $9'
      const gia = [r.id, r.docName, r.owner, r.ten, r.email, JSON.stringify(r.cauHoi), JSON.stringify(r.traLoi), r.nguoiDungId ?? null, r.phamViLucNop ?? 'cong_khai']
      if (r.tranMoiForm === undefined) {
        await pool.query(`INSERT INTO form_phan_hoi ${cot} VALUES (${giaTri})`, gia)
        return true
      }
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        // Trần chờ khoá RIÊNG cho transaction này. `SET` không nhận
        // bind parameter ở PostgreSQL (đã xác nhận thủ công: `SET LOCAL
        // lock_timeout = $1` báo lỗi cú pháp), nhưng nối chuỗi trực tiếp AN
        // TOÀN ở đây vì `TRAN_KHOA_PHAN_HOI_MS` là hằng số trong code, không
        // phải input của agent/khách vãng lai.
        await client.query(`SET LOCAL lock_timeout = ${TRAN_KHOA_PHAN_HOI_MS}`)
        // `INSERT … SELECT … WHERE count < N` MỘT MÌNH chưa cứng: hai transaction
        // READ COMMITTED cùng thấy count = N-1 rồi cùng ghi. Advisory lock theo
        // doc_name xếp hàng các lượt nộp vào CÙNG form; form khác không chờ nhau.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [r.docName])
        // Đếm theo (owner, doc_name) để đi cột dẫn của `form_phan_hoi_owner_doc_idx`
        // — đang giữ lock, quét cả index mỗi lượt nộp là kéo dài critical section
        // vô ích; doc_name nhúng owner nên thêm điều kiện không đổi kết quả.
        const res = await client.query(
          `INSERT INTO form_phan_hoi ${cot}
           SELECT ${giaTri}
           WHERE (SELECT count(*) FROM form_phan_hoi WHERE owner = $3 AND doc_name = $2) < $10`,
          [...gia, r.tranMoiForm],
        )
        await client.query('COMMIT')
        client.release()
        return (res.rowCount ?? 0) > 0
      } catch (err) {
        await rollbackVaNha(client)
        // 55P03 = lock_not_available: chờ khoá quá TRAN_KHOA_PHAN_HOI_MS — cùng
        // nếp "form đầy" với nhánh WHERE count < N phía trên (trả false → route
        // dịch 429 qua-tran), KHÔNG phải 503 unavailable: spam nặng chạm khoá
        // không nên trông như DB chết.
        if ((err as { code?: unknown }).code === '55P03') return false
        throw err
      }
    },
    async listPhanHoi(owner, docName, t) {
      const trang = dieuKienTrang(owner, docName, t)
      const res = await pool.query<Pick<PhanHoiDbRowTrang, 'id' | 'ten' | 'email' | 'nop_luc' | 'nop_luc_tho' | 'nguoi_dung_id' | 'pham_vi_luc_nop'>>(
        `SELECT id, ten, email, nop_luc, nguoi_dung_id, pham_vi_luc_nop, ${NOP_LUC_THO_SQL} AS nop_luc_tho FROM form_phan_hoi
         ${trang.sql}`,
        trang.gia,
      )
      return catTrang(res.rows, t, (r) => ({ id: r.id, ten: r.ten, email: r.email, nopLuc: r.nop_luc.toISOString(), nguoiDungId: r.nguoi_dung_id, phamViLucNop: phamViLucNopTuHang(r.pham_vi_luc_nop) }))
    },
    async listPhanHoiChiTiet(owner, docName, t) {
      const trang = dieuKienTrang(owner, docName, t)
      const res = await pool.query<PhanHoiDbRowTrang>(
        `SELECT id, doc_name, ten, email, cau_hoi, tra_loi, nop_luc, nguoi_dung_id, pham_vi_luc_nop, ${NOP_LUC_THO_SQL} AS nop_luc_tho FROM form_phan_hoi
         ${trang.sql}`,
        trang.gia,
      )
      return catTrang(res.rows, t, (r) => ({ id: r.id, docName: r.doc_name, ten: r.ten, email: r.email, cauHoi: r.cau_hoi, traLoi: r.tra_loi, nopLuc: r.nop_luc.toISOString(), nguoiDungId: r.nguoi_dung_id, phamViLucNop: phamViLucNopTuHang(r.pham_vi_luc_nop) }))
    },
    async readPhanHoi(owner, docName, id) {
      const res = await pool.query<PhanHoiDbRow>(
        `SELECT id, doc_name, ten, email, cau_hoi, tra_loi, nop_luc, nguoi_dung_id, pham_vi_luc_nop FROM form_phan_hoi
         WHERE owner = $1 AND doc_name = $2 AND id = $3`,
        [owner, docName, id],
      )
      const r = res.rows[0]
      if (r === undefined) return null
      return { id: r.id, docName: r.doc_name, ten: r.ten, email: r.email, cauHoi: r.cau_hoi, traLoi: r.tra_loi, nopLuc: r.nop_luc.toISOString(), nguoiDungId: r.nguoi_dung_id, phamViLucNop: phamViLucNopTuHang(r.pham_vi_luc_nop) }
    },
    async deletePhanHoi(owner, docName, id) {
      const res = await pool.query(
        'DELETE FROM form_phan_hoi WHERE owner = $1 AND doc_name = $2 AND id = $3',
        [owner, docName, id],
      )
      return (res.rowCount ?? 0) > 0
    },
    async xoaPhanHoiCuaDocs(owner, docNames) {
      if (docNames.length === 0) return 0
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const res = await client.query(
          'DELETE FROM form_phan_hoi WHERE owner = $1 AND doc_name = ANY($2::text[])',
          [owner, docNames],
        )
        await client.query('DELETE FROM form_da_xem WHERE owner = $1 AND doc_name = ANY($2::text[])', [owner, docNames])
        await client.query('COMMIT')
        client.release()
        return res.rowCount ?? 0
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async demPhanHoi(docName) {
      const res = await pool.query<{ n: string }>('SELECT count(*)::text AS n FROM form_phan_hoi WHERE doc_name = $1', [docName])
      return Number(res.rows[0]?.n ?? '0')
    },
    async docDanhSachMoi(docName) {
      const res = await pool.query<{ email: string }>(
        'SELECT email FROM chia_se_dich_danh WHERE doc_name = $1 ORDER BY thu_tu, email',
        [docName],
      )
      return res.rows.map((r) => r.email)
    },
    async datDanhSachMoi(docName, emails) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query('DELETE FROM chia_se_dich_danh WHERE doc_name = $1', [docName])
        // Một câu lệnh, `thu_tu` = vị trí trong mảng: `now()` cố định suốt transaction
        // nên KHÔNG thể dùng `moi_luc` để giữ thứ tự (mọi hàng cùng một mốc).
        if (emails.length > 0) {
          await client.query(
            `INSERT INTO chia_se_dich_danh (doc_name, email, thu_tu)
             SELECT $1, t.email, t.n FROM unnest($2::text[]) WITH ORDINALITY AS t(email, n)
             ON CONFLICT DO NOTHING`,
            [docName, emails],
          )
        }
        await client.query('COMMIT')
        client.release()
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async duocMoi(docName, email) {
      const res = await pool.query('SELECT 1 FROM chia_se_dich_danh WHERE doc_name = $1 AND email = $2', [docName, email])
      return (res.rowCount ?? 0) > 0
    },
    async listChiaSeVoiToi(email) {
      const res = await pool.query<{ slug: string; doc_name: string; title: string; icon: string | null; che_do: string; chu_email: string | null }>(
        `SELECT pl.slug, pl.doc_name, pl.title, pl.icon, pl.che_do, nd.email AS chu_email
         FROM chia_se_dich_danh c
         JOIN public_links pl ON pl.doc_name = c.doc_name
         LEFT JOIN nguoi_dung nd ON nd.id = pl.owner
         WHERE c.email = $1 AND pl.pham_vi = 'dich_danh'
         ORDER BY c.moi_luc DESC, pl.slug`,
        [email],
      )
      return res.rows.map((r) => ({
        slug: r.slug, docName: r.doc_name, title: r.title, icon: r.icon,
        cheDo: cheDoTuHang(r.che_do), chuEmail: r.chu_email,
      }))
    },
    async listNguoiDung() {
      const res = await pool.query<{ id: string; email: string }>('SELECT id, email FROM nguoi_dung ORDER BY email')
      return res.rows
    },
    async daNop(docName, nguoiDungId) {
      // Cùng vị từ với partial unique index `form_phan_hoi_mot_lan_idx`: phản hồi nộp lúc
      // link còn cong_khai KHÔNG tính là "đã nộp" khi chủ đổi sang dich_danh.
      const res = await pool.query("SELECT 1 FROM form_phan_hoi WHERE doc_name = $1 AND nguoi_dung_id = $2 AND pham_vi_luc_nop = 'dich_danh' LIMIT 1", [docName, nguoiDungId])
      return (res.rowCount ?? 0) > 0
    },
    async layThongBaoCho() {
      // MỘT câu cho mọi form (tránh N+1): `LATERAL` chạy phần đếm/liệt kê
      // cho từng hàng `public_links`. `nop_luc > pl.thong_bao_gui_luc` so ngay
      // trong SQL nên mốc không đi vòng qua Date của JS (mất micro giây — xem
      // docblock ThongBaoCho.mocMoiTho); chỉ `moc_moi_tho` trả ra là chuỗi thô.
      // Lọc thêm `p.owner = pl.owner` (luôn bằng nhau, xem INSERT insertPhanHoi)
      // để khớp cột dẫn của `form_phan_hoi_owner_doc_idx (owner, doc_name,
      // nop_luc DESC)` — thiếu nó Postgres phải seq scan cả bảng mỗi form.
      const res = await pool.query<{
        doc_name: string; title: string; owner: string; chat_id: string; so: string; moc_moi_tho: string
        nguoi: { ten: string | null; email: string | null }[]
      }>(
        `SELECT pl.doc_name, pl.title, pl.owner, tb.chat_id, m.so, m.moc_moi_tho, m.nguoi
         FROM public_links pl
         JOIN thong_bao_telegram tb ON tb.owner = pl.owner
         JOIN LATERAL (
           SELECT count(*)::text AS so,
                  to_char(max(p.nop_luc) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS moc_moi_tho,
                  COALESCE((
                    SELECT json_agg(json_build_object('ten', d.ten, 'email', d.email) ORDER BY d.nop_luc, d.id)
                    FROM (
                      SELECT ten, email, nop_luc, id FROM form_phan_hoi d0
                      WHERE d0.owner = pl.owner AND d0.doc_name = pl.doc_name AND d0.nop_luc > pl.thong_bao_gui_luc
                      ORDER BY nop_luc, id LIMIT $1
                    ) d
                  ), '[]'::json) AS nguoi
           FROM form_phan_hoi p
           WHERE p.owner = pl.owner AND p.doc_name = pl.doc_name AND p.nop_luc > pl.thong_bao_gui_luc
         ) m ON m.so::int > 0
         WHERE pl.che_do = 'form' AND pl.thong_bao
         ORDER BY pl.doc_name`,
        [SO_NGUOI_TRONG_TIN],
      )
      return res.rows.map((r) => ({
        docName: r.doc_name, title: r.title, owner: r.owner, chatId: r.chat_id, so: Number(r.so),
        nguoi: r.nguoi, mocMoiTho: r.moc_moi_tho,
      }))
    },
    async datMocThongBao(docName, mocTho) {
      await pool.query(
        'UPDATE public_links SET thong_bao_gui_luc = $2::timestamptz WHERE doc_name = $1 AND thong_bao_gui_luc < $2::timestamptz',
        [docName, mocTho],
      )
    },
    async docTelegramChatId(owner) {
      const res = await pool.query<{ chat_id: string }>('SELECT chat_id FROM thong_bao_telegram WHERE owner = $1', [owner])
      return res.rows[0]?.chat_id ?? null
    },
    async luuTelegramChatId(owner, chatId) {
      if (chatId === null) {
        await pool.query('DELETE FROM thong_bao_telegram WHERE owner = $1', [owner])
        return
      }
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          `INSERT INTO thong_bao_telegram (owner, chat_id, cap_nhat_luc) VALUES ($1, $2, now())
           ON CONFLICT (owner) DO UPDATE SET chat_id = EXCLUDED.chat_id, cap_nhat_luc = now()`,
          [owner, chatId],
        )
        // Không hồi tố: nối Telegram không xả các phản hồi cũ thành một tin.
        await client.query('UPDATE public_links SET thong_bao_gui_luc = now() WHERE owner = $1', [owner])
        await client.query('COMMIT')
        client.release()
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async demChuaXem(owner) {
      const res = await pool.query<{ doc_name: string; so: string }>(
        `SELECT p.doc_name, count(*)::text AS so FROM form_phan_hoi p
         LEFT JOIN form_da_xem x ON x.owner = p.owner AND x.doc_name = p.doc_name
         WHERE p.owner = $1 AND (x.xem_luc IS NULL OR p.nop_luc > x.xem_luc)
         GROUP BY p.doc_name`,
        [owner],
      )
      return res.rows.map((r) => ({ docName: r.doc_name, so: Number(r.so) }))
    },
    async danhDauDaXem(owner, docName) {
      // Mốc lấy now() Ở SERVER, không nhận từ client: nopLuc client đã qua
      // toISOString (mất micro giây) → so `>` để một phản hồi "chưa xem" mãi.
      await pool.query(
        `INSERT INTO form_da_xem (owner, doc_name, xem_luc) VALUES ($1, $2, now())
         ON CONFLICT (owner, doc_name) DO UPDATE SET xem_luc = now()`,
        [owner, docName],
      )
    },
  }
}
