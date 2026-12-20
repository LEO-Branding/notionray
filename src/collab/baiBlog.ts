// Mô hình luồng bài blog: trạng thái bài + khối SEO là
// trường HẠNG NHẤT trong meta trang. Module này chỉ chứa kiểu và
// parse/serialize/validate — KHÔNG chạm Y.Doc (việc của workspace.ts), không
// chứa copy UI (nhãn hiển thị ở components/BadgeTrangThaiBai.tsx, câu lỗi ở components/loiSeo.ts). Server có
// bản mirror chép tay trong server/src/agentApi.ts — đổi trần/hình dạng ở đây
// PHẢI sửa cả bên đó, không gì tự bắt.

export const DANH_SACH_TRANG_THAI_BAI = [
  'y_tuong', 'dang_viet', 'san_sang', 'dang_dang', 'da_dang', 'loi_dang',
  // `go_dang` = ý định gỡ (tác giả gạt, hoặc nút
  // "Gỡ" ở blog PATCH ngược); `da_go` = dispatcher đã DELETE mọi đích. Đăng lại: gạt san_sang.
  'go_dang', 'da_go',
] as const

/** Vắng mặt (`undefined` trong PageMeta) = trang thường, ngoài luồng blog.
 *  `dang_dang`/`da_dang`/`loi_dang` theo quy ước do DISPATCHER (workflow
 *  ngoài) đặt qua PATCH agent: `dang_dang` khi nhận việc, hai giá trị
 *  còn lại khi chốt. KHÔNG cài state machine cứng (một người dùng,
 *  ràng buộc cứng chỉ tạo ma sát) — dropdown vẫn cho chọn mọi giá trị. */
export type TrangThaiBai = (typeof DANH_SACH_TRANG_THAI_BAI)[number]

export function laTrangThaiBai(v: unknown): v is TrangThaiBai {
  return typeof v === 'string' && (DANH_SACH_TRANG_THAI_BAI as readonly string[]).includes(v)
}

/** Meta SEO bản VI — worker phát hành dùng NGUYÊN khi publish ("editor
 *  chốt"); `tags`/`tuKhoa` là hai danh sách tách biệt vì blog dùng tags làm
 *  taxonomy còn tuKhoa chỉ nuôi bước dịch/meta. */
export interface SeoBai {
  title?: string
  description?: string
  tags?: string[]
  tuKhoa?: string[]
}

// Trần theo hiển thị SERP. Server mirror cùng giá trị (agentApi.ts).
export const TRAN_SEO_TITLE = 70
export const TRAN_SEO_DESCRIPTION = 200
export const TRAN_SEO_MANG = 10
export const TRAN_SEO_MUC = 50

/** Lỗi SEO: mã kèm tham số, để file này giữ 0 import (không có `t()`); UI tra câu
 *  chữ theo `ma` + `truong` (PanelSeo `thongDiepLoiSeo`). */
export type LoiSeo =
  | { ma: 'title'; tran: number }
  | { ma: 'description'; tran: number }
  | { ma: 'mangQuaTran'; truong: 'tags' | 'tuKhoa'; tran: number }
  | { ma: 'mucRong'; truong: 'tags' | 'tuKhoa' }
  | { ma: 'mucQuaDai'; truong: 'tags' | 'tuKhoa'; tran: number }

/** Lỗi ĐẦU TIÊN gặp phải; null = hợp lệ. */
export function kiemTraSeoBai(seo: SeoBai): LoiSeo | null {
  if (seo.title !== undefined && seo.title.length > TRAN_SEO_TITLE)
    return { ma: 'title', tran: TRAN_SEO_TITLE }
  if (seo.description !== undefined && seo.description.length > TRAN_SEO_DESCRIPTION)
    return { ma: 'description', tran: TRAN_SEO_DESCRIPTION }
  for (const [truong, mang] of [['tags', seo.tags], ['tuKhoa', seo.tuKhoa]] as const) {
    if (mang === undefined) continue
    if (mang.length > TRAN_SEO_MANG) return { ma: 'mangQuaTran', truong, tran: TRAN_SEO_MANG }
    if (mang.some((m) => m.length === 0)) return { ma: 'mucRong', truong }
    if (mang.some((m) => m.length > TRAN_SEO_MUC))
      return { ma: 'mucQuaDai', truong, tran: TRAN_SEO_MUC }
  }
  return null
}

export function laSeoRong(seo: SeoBai): boolean {
  return (seo.title === undefined || seo.title === '')
    && (seo.description === undefined || seo.description === '')
    && (seo.tags === undefined || seo.tags.length === 0)
    && (seo.tuKhoa === undefined || seo.tuKhoa.length === 0)
}

const mangChuoi = (v: unknown): string[] | undefined =>
  Array.isArray(v) && v.every((m): m is string => typeof m === 'string') ? v : undefined

/**
 * Đọc KHOAN DUNG chuỗi JSON lưu trong Y.Map: sai kiểu / JSON hỏng / không phải
 * object → `undefined`; field lạ và field sai kiểu bị bỏ. KHÔNG cắt chuỗi vượt
 * trần — dữ liệu do bundle mới hơn ghi có thể mang trần khác, trần chỉ siết
 * lúc GHI (kiemTraSeoBai). Khối rỗng ruột → `undefined` để "chưa đặt" chỉ có
 * MỘT hình dạng.
 */
export function parseSeoBai(v: unknown): SeoBai | undefined {
  if (typeof v !== 'string') return undefined
  let tho: unknown
  try {
    tho = JSON.parse(v)
  } catch {
    return undefined
  }
  if (typeof tho !== 'object' || tho === null || Array.isArray(tho)) return undefined
  const o = tho as Record<string, unknown>
  const seo: SeoBai = {}
  if (typeof o.title === 'string') seo.title = o.title
  if (typeof o.description === 'string') seo.description = o.description
  const tags = mangChuoi(o.tags)
  if (tags !== undefined) seo.tags = tags
  const tuKhoa = mangChuoi(o.tuKhoa)
  if (tuKhoa !== undefined) seo.tuKhoa = tuKhoa
  return laSeoRong(seo) ? undefined : seo
}

/**
 * Ép khối SEO về đúng trần — dành cho ĐƯỜNG NHẬP (file backup chỉnh tay, state
 * nhập từ bản app khác). `parseSeoBai` cố tình KHÔNG cắt trần, nên nếu đường
 * nhập cũng không cắt thì một giá trị quá khổ nằm im trong Y.Doc và khoá cứng
 * panel SEO: `kiemTraSeoBai` trả lỗi của field quá khổ đó ở MỌI lượt ghi, kể
 * cả khi người dùng đang sửa field khác, và thông điệp lỗi trỏ sang ô họ không
 * đụng tới. Cùng vai trò `normalizeImportedCauHinhCot` của storage.ts.
 *
 * CẮT chứ không bỏ field: giữ được phần đầu người dùng đã viết. Mục rỗng bị bỏ
 * (khớp `kiemTraSeoBai`), cắt mục TRƯỚC khi lọc rỗng thì một mục toàn khoảng
 * trắng vẫn là mục hợp lệ — đó là chủ đích, hàm này không trim.
 */
export function epTranSeoBai(seo: SeoBai): SeoBai {
  const mang = (m: string[]): string[] => m
    .map((x) => x.slice(0, TRAN_SEO_MUC))
    .filter((x) => x.length > 0)
    .slice(0, TRAN_SEO_MANG)
  const ra: SeoBai = {}
  if (seo.title !== undefined) ra.title = seo.title.slice(0, TRAN_SEO_TITLE)
  if (seo.description !== undefined) ra.description = seo.description.slice(0, TRAN_SEO_DESCRIPTION)
  if (seo.tags !== undefined) ra.tags = mang(seo.tags)
  if (seo.tuKhoa !== undefined) ra.tuKhoa = mang(seo.tuKhoa)
  return ra
}

/** Cổng DUY NHẤT cho dữ liệu SEO đi vào từ NGOÀI (file backup, state nhập):
 *  đọc khoan dung rồi ép trần, rỗng ruột sau khi cắt → `undefined`. Khác
 *  `parseSeoBai` — hàm đó phục vụ đường đọc NỘI BỘ từ Y.Doc và cố tình giữ
 *  nguyên giá trị vượt trần. */
export function chuanHoaSeoNhap(v: unknown): SeoBai | undefined {
  const seo = parseSeoBai(v)
  if (seo === undefined) return undefined
  const ep = epTranSeoBai(seo)
  return laSeoRong(ep) ? undefined : ep
}

/** Caller validate trước bằng `kiemTraSeoBai`. Field rỗng bị bỏ, thứ tự khoá
 *  cố định — hai lượt ghi cùng nội dung ra CÙNG một chuỗi. */
export function serializeSeoBai(seo: SeoBai): string {
  const gon: SeoBai = {}
  if (seo.title !== undefined && seo.title !== '') gon.title = seo.title
  if (seo.description !== undefined && seo.description !== '') gon.description = seo.description
  if (seo.tags !== undefined && seo.tags.length > 0) gon.tags = seo.tags
  if (seo.tuKhoa !== undefined && seo.tuKhoa.length > 0) gon.tuKhoa = seo.tuKhoa
  return JSON.stringify(gon)
}

/** Một lượt sửa MỘT trường SEO; giá trị rỗng (`''` / `[]`) nghĩa là XOÁ trường
 *  đó, theo đúng quy ước "rỗng ~ vắng mặt" của cả module (xem `laSeoRong`).
 *
 *  SUY TỪ `SeoBai` chứ không viết tay: bản viết tay chặn được nhầm chuỗi/mảng
 *  nhưng KHÔNG chặn được việc quên nối dây khi ai đó thêm trường thứ năm vào
 *  `SeoBai` — đã đo, tsc xanh trơn. Với dạng suy này, trường mới sinh thêm một
 *  nhánh union và `default` của `gopTruongSeo` đỏ ngay. (Nó KHÔNG bắt được việc
 *  xoá một `case` sẵn có: tsc gộp các nhánh cùng hình nên `PatchSeo` thực chất
 *  chỉ có hai thành viên — chỗ đó do test trong `baiBlog.test.ts` canh.) */
export type PatchSeo = {
  [K in keyof Required<SeoBai>]: { truong: K; giaTri: NonNullable<SeoBai[K]> }
}[keyof Required<SeoBai>]

/** Khối SEO sau khi thay ĐÚNG một trường; giá trị rỗng gỡ trường đó ra. Tồn tại
 *  để chỉ có MỘT định nghĩa "patch nghĩa là gì", dùng chung cho đường ghi Y.Doc
 *  (`patchSeoBai`) và cho chỗ panel đoán trước chữ ký của lượt ghi mình vừa gửi.
 *  Không sửa `seo` truyền vào. */
export function gopTruongSeo(seo: SeoBai, patch: PatchSeo): SeoBai {
  const ra: SeoBai = { ...seo }
  // Bốn nhánh viết tay chứ không phải `ra[patch.truong] = patch.giaTri`: gán
  // qua khoá động làm tsc gộp kiểu hai bên union lại và mất luôn gate chuỗi/mảng.
  switch (patch.truong) {
    case 'title':
      if (patch.giaTri === '') delete ra.title
      else ra.title = patch.giaTri
      break
    case 'description':
      if (patch.giaTri === '') delete ra.description
      else ra.description = patch.giaTri
      break
    case 'tags':
      if (patch.giaTri.length === 0) delete ra.tags
      else ra.tags = patch.giaTri
      break
    case 'tuKhoa':
      if (patch.giaTri.length === 0) delete ra.tuKhoa
      else ra.tuKhoa = patch.giaTri
      break
    default: {
      // Gate cho trường MỚI thêm vào `SeoBai` mà quên nối dây ở đây. `void` là
      // bắt buộc — biến chỉ khai mà không dùng sẽ bị lint gỡ mất cùng cái gate.
      const _phuDu: never = patch
      void _phuDu
    }
  }
  return ra
}

// ---- Đích phát hành + ghi chú phát hành ----------------------
//
// `dichPhatHanh` là danh sách TÊN CẤU HÌNH của web đích (khớp
// `phat_hanh.dich[].ten` bên dispatcher), không phải nhãn hiển thị — vì thế
// dạng bị siết chặt (chữ thường, số, gạch ngang) và KHÔNG có bước "sửa hộ":
// một tên bị đổi im lặng là một địa chỉ khác. Rỗng/vắng = đích mặc định của
// dispatcher. Server mirror cùng trần + cùng regex trong agentApi.ts.
export const TRAN_DICH_MANG = 10
export const TRAN_DICH_MUC = 50
export const DANG_TEN_DICH = /^[a-z0-9][a-z0-9-]*$/
/** `ghiChuPhatHanh` do dispatcher ghi (bản chiếu của ledger) — UI
 *  chỉ hiển thị. Trần theo một dòng tóm tắt vài đích. */
export const TRAN_GHI_CHU_PHAT_HANH = 500

export function laTenDich(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= TRAN_DICH_MUC && DANG_TEN_DICH.test(v)
}

/** Lỗi đích phát hành: mã kèm tham số (xem `LoiSeo`); UI dịch ở PanelSeo. */
export type LoiDich =
  | { ma: 'quaTranMang'; tran: number }
  | { ma: 'quaTranMuc'; tran: number }
  | { ma: 'dangTen' }
  | { ma: 'trung' }

/** Lỗi ĐẦU TIÊN; null = hợp lệ. */
export function kiemTraDichPhatHanh(dich: string[]): LoiDich | null {
  if (dich.length > TRAN_DICH_MANG) return { ma: 'quaTranMang', tran: TRAN_DICH_MANG }
  for (const ten of dich) {
    if (ten.length > TRAN_DICH_MUC) return { ma: 'quaTranMuc', tran: TRAN_DICH_MUC }
    if (!DANG_TEN_DICH.test(ten)) return { ma: 'dangTen' }
  }
  if (new Set(dich).size !== dich.length) return { ma: 'trung' }
  return null
}

/**
 * Đọc KHOAN DUNG danh sách đích — dùng cho CẢ đường đọc Y.Map (listPages) lẫn
 * đường nhập file (migratePage/importIntoWorkspace). Khác `parseSeoBai`/
 * `chuanHoaSeoNhap` (hai hàm vì seo cố tình không cắt ở đường đọc nội bộ):
 * ở đây mục hỏng bị BỎ ở cả hai đường, vì (1) không có cách "cắt" một tên mà
 * không đổi địa chỉ, và (2) bỏ mục hỏng KHÔNG khoá panel — lượt ghi kế tiếp
 * từ panel ghi lại mảng đã sạch, tự lành. Luôn trả mảng MỚI: Y.Map trả về
 * đúng tham chiếu đã lưu, để lọt ra ngoài là caller sửa được CRDT ngoài
 * transact.
 */
export function chuanHoaDichPhatHanh(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const ra: string[] = []
  for (const m of v) {
    if (laTenDich(m) && !ra.includes(m)) ra.push(m)
    if (ra.length === TRAN_DICH_MANG) break
  }
  return ra.length === 0 ? undefined : ra
}

// `export` cho gate mirror ở server/src/agentApi.test.ts (so source + flags).
export const DANG_HEN_DANG = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/

/** Một instant ISO 8601 UTC đuôi `Z` mà `Date.parse` đọc được VÀ không bị cuộn ngày —
 *  dispatcher (Go, `time.Parse(RFC3339)`) từ chối `02-30`, `04-31`, giờ `24`, nên phải
 *  loại ở biên: `Date.parse` lặng lẽ cuộn chúng sang ngày khác. */
export function laHenDang(v: unknown): v is string {
  if (typeof v !== 'string' || !DANG_HEN_DANG.test(v)) return false
  const ms = Date.parse(v)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === v.slice(0, 19)
}

/** Chuỗi khác rỗng, CẮT về trần (chữ hiển thị nên cắt là chấp nhận được);
 *  rỗng/sai kiểu → `undefined` để "chưa có ghi chú" chỉ có một hình dạng. */
export function chuanHoaGhiChuPhatHanh(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length === 0) return undefined
  return v.slice(0, TRAN_GHI_CHU_PHAT_HANH)
}
