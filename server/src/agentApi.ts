// server/src/agentApi.ts
//
// Route cho AI agent (xem docs/agent-api.md).
// Mọi thao tác ghi đi qua direct connection của Hocuspocus — cùng instance
// đang phục vụ sync nên merge CRDT tự nhiên và persist theo đường debounce sẵn
// có; KHÔNG BAO GIỜ ghi thẳng bảng documents. Trao đổi với bộ chuyển đổi CHỈ
// bằng Uint8Array + JSON (xem ghi chú ranh giới trong chuyenDoiHeadless.ts).
//
// Đường ĐỌC thì ngược lại: KHÔNG mở direct connection (xem `docUpdate`).
import type { Context, Hono } from 'hono'
import * as Y from 'yjs'
import { workerConLamDuoc, type Db } from './db.js'
import type { Env } from './env.js'
import type { NguCanhTrucTiep } from './collab.js'
import { pageIdTrongDoc } from './publicTree.js'
import { taoBoTimToanVan } from './timToanVan.js'

/** Mirror chép tay của `TrangThaiBai`/`SeoBai` (src/collab/baiBlog.ts) — cùng
 *  lý do trùng lặp có chủ đích như `TrangMeta`/`NhomMeta` bên dưới: server
 *  không import được từ src/. Đổi giá trị/trần ở baiBlog.ts PHẢI sửa ở đây. */
export type TrangThaiBaiServer =
  | 'y_tuong' | 'dang_viet' | 'san_sang' | 'dang_dang' | 'da_dang' | 'loi_dang'
  // Hai trạng thái gỡ bài: `go_dang`
  // là ý định gỡ (tác giả gạt, hoặc nút "Gỡ" ở blog PATCH ngược); `da_go` là
  // dispatcher đã DELETE mọi đích.
  | 'go_dang' | 'da_go'
export interface SeoTrang {
  title?: string
  description?: string
  tags?: string[]
  tuKhoa?: string[]
}

/** Bản sao interface PageMeta của src/collab/workspace.ts — server không import
 *  được từ src/ (rootDir), trùng lặp CÓ CHỦ ĐÍCH. Thêm/đổi tên field ở
 *  `PageMeta` mà quên đồng bộ ở đây thì field đó lặng lẽ không tới được agent;
 *  test round-trip qua chuyenDoiHeadless chỉ bắt được ca ĐỔI TÊN field đang
 *  dùng, không bắt được ca thêm field mới. */
export interface TrangMeta {
  id: string
  title: string
  order: number
  createdAt: string
  parentId?: string
  icon?: string
  categoryId?: string
  deletedAt?: string
  layout?: 'note' | 'doc'
  accent?: string
  cauHinhCot?: string
  trangThaiBai?: TrangThaiBaiServer
  seo?: SeoTrang
  dichPhatHanh?: string[]
  ghiChuPhatHanh?: string
  /** Tóm tắt một câu — bản chép tay của `PageMeta.tomTat`;
   *  bundle đã chuẩn hoá ở tầng đọc. */
  tomTat?: string
  /** Bản chép tay của `PageMeta.henDang`/`ngonNguGoc` (instant UTC đuôi `Z` / ngôn ngữ bản gốc). */
  henDang?: string
  /** Bản chép tay của `PageMeta.henDangLoi`: khoá `henDang` có mặt nhưng hỏng. */
  henDangLoi?: true
  ngonNguGoc?: 'vi' | 'en'
  /** Chỉ mục liên kết ĐI — mảng id trang đích mà
   *  trang này nhắc tới qua `?page=`, tính lại từ scanner mỗi lượt ghi nội
   *  dung. Dẫn xuất, không phải nguồn chân lý — xem `baoRa`/route `/backlinks`.
   *
   *  VẮNG MẶT GỘP HAI NGHĨA (giống `PageMeta.lienKet` bên app): đã quét và
   *  không trỏ ai, HAY chưa từng quét (trang tạo trước tính năng này, chưa qua
   *  lượt ghi nội dung nào). Client đọc trường này để dựng đồ thị KHÔNG được
   *  suy ra "trang không có liên kết" từ chỗ nó vắng. */
  lienKet?: string[]
  /** Nhãn tự do — mảng chuỗi thuần, bản chép tay của
   *  `PageMeta.nhan`; bundle đã chuẩn hoá ở tầng đọc. */
  nhan?: string[]
}

/** Nhóm (category) như bundle trả về. Bản chép tay của `CategoryMeta`
 *  (`src/collab/workspace.ts`) vì server không import được từ `src/`
 *  (rootDir) — trùng lặp CÓ CHỦ ĐÍCH, giống `TrangMeta`/`PageMeta` ở trên.
 *  KHÔNG có gì ép hai bên khớp nhau: gate kiểu của `TEN_HAM_CHUYEN_DOI` chỉ
 *  đối chiếu TÊN HÀM, không đối chiếu chữ ký. Đổi tên field ở `CategoryMeta`
 *  mà quên sửa ở đây thì cả hai phía vẫn biên dịch xanh, còn route destructure
 *  ra `undefined` và field lặng lẽ biến mất khỏi JSON trả cho agent. */
export interface NhomMeta {
  id: string
  name: string
  order: number
}

export interface BoChuyenDoi {
  markdownToBlocks(markdown: string): unknown[]
  /** `workspaceUpdate` để `@trang` ra tên trang thật thay vì id — xem bundle. */
  docMarkdownTuUpdate(update: Uint8Array, workspaceUpdate?: Uint8Array): string
  docLoaiMatMat(update: Uint8Array): string[]
  suaNoiDungUpdate(hienTai: Uint8Array | null, blocks: unknown[], cheDo: 'append' | 'replace'): Uint8Array
  docDanhSachTrang(update: Uint8Array): TrangMeta[]
  docDanhSachNhom(update: Uint8Array): NhomMeta[]
  taoTrangUpdate(hienTai: Uint8Array | null, meta: TrangMeta): Uint8Array
  suaMetaUpdate(
    hienTai: Uint8Array, id: string,
    thayDoi: {
      title?: string; icon?: string | null
      trangThaiBai?: TrangThaiBaiServer | null; seo?: SeoTrang | null
      dichPhatHanh?: string[] | null; ghiChuPhatHanh?: string | null; tomTat?: string | null
      lienKet?: string[]; nhan?: string[] | null
      henDang?: string | null; ngonNguGoc?: 'vi' | 'en' | null
    },
  ): Uint8Array
  /** Text thuần THEO BLOCK (ô bảng là phần tử riêng, bỏ ô công thức) — đầu vào
   *  của tìm toàn văn. */
  docTextTuUpdate(update: Uint8Array): string[]
  /** Chuẩn hoá tìm kiếm (thường hoá, bỏ dấu, đ→d) — cùng một hàm với app, KHÔNG
   *  chép tay sang server (một bản chép tay sẽ lệch dần, như mirror `khoaNhan`). */
  normalizeForSearch(s: string): string
  createId(): string
  /** Thay khối `dubtrack` (và heading "Lồng tiếng" ngay trước nó) cùng
   *  (videoId, giong) bằng `blocksMoi`, chèn tại vị trí khối cuối cùng bị thay;
   *  không có khối trùng → giống hệt `suaNoiDungUpdate(…, 'append')` (dùng ở
   *  `/xong` long_tieng). */
  thayDubtrackUpdate(hienTai: Uint8Array, blocksMoi: unknown[], khoa: { videoId: string; giong: string }): Uint8Array
  /** Mọi URL file mà trang tham chiếu, đọc từ BLOCK JSON (đầu vào cho GC file)
   *  — xem docstring đầy đủ trong `chuyenDoiHeadless.ts`. `null` nghĩa
   *  là KHÔNG ĐỌC ĐƯỢC trang (gốc không phải `blockGroup`, hoặc conversion đã
   *  loại một khối lạ), KHÁC HẲN `[]` = trang không tham chiếu file nào: người
   *  gọi phải GIỮ NGUYÊN refs hiện có khi nhận `null`, vì đưa `[]` vào
   *  `dongBoFileRefsCuaTrang` là xoá sạch ref của trang. */
  docThamChieuFile(update: Uint8Array): ThamChieuFile[] | null
  /** Subtitle rows + dubtracks of `videoId` on a page, read the way the worker
   *  reads them — input of the shared dub store. `null` = page
   *  unreadable, same guard as `docThamChieuFile`. */
  docDuLieuLongTieng(update: Uint8Array, videoId: string): DuLieuLongTieng | null
  /** Table under heading `tieuDe` as keyed rows. */
  docBangUpdate(update: Uint8Array, tieuDe: string): BangDoc | { loi: LoiBang }
  /** Upsert or delete ONE row as a cell-level Y update; `update: null` = no-op. */
  suaHangBangUpdate(hienTai: Uint8Array, yc: YeuCauSuaHang): KetQuaSuaHang
  /** Phiên bản hợp đồng — hằng số, không phải hàm; xem `PHIEN_BAN_CHUYEN_DOI`. */
  readonly PHIEN_BAN_CHUYEN_DOI: number
}

/** Bản chép tay của `ThamChieuFile` (`src/agent/chuyenDoiHeadless.ts`) —
 *  cùng lý do trùng lặp có chủ đích như `TrangMeta`/`NhomMeta` ở trên. */
export interface ThamChieuFile { url: string; videoId: string | null; giong: string | null }

/** Hand copy of `DuLieuLongTieng` (`src/blocknote/blocks/youtube/bangLongTieng.ts`),
 *  only the fields the server reads — same deliberate duplication as above. */
export interface HangLongTieng { batDauMs: number; ketThucMs: number; viet: string; goc: string }
export interface DubtrackTrenTrang {
  /** Raw fence JSON — a reuse copies it verbatim. */
  source: string
  giong: string
  segments: { i: number; batDauMs?: number }[]
}
export interface DuLieuLongTieng { bang: HangLongTieng[] | null; dubtracks: DubtrackTrenTrang[] }

/** Hand copies of `src/agent/bangAgent.ts` — same deliberate duplication as above. */
export type LoiBang = 'khong_co_bang' | 'tieu_de_trung' | 'bang_khong_chuan'
export interface BangDoc { cot: string[]; hang: { khoa: string; o: Record<string, string>; rev: string }[]; khoaTrung: string[] }
export interface YeuCauSuaHang { tieuDe: string; khoa: string; o?: Record<string, string>; ifMatch?: string; xoa?: boolean }
export type KetQuaSuaHang =
  | { ketQua: { khoa: string; rev: string; taoMoi: boolean } | { khoa: string; daXoa: boolean }; update: Uint8Array | null }
  | { loi: LoiBang | 'bang_co_cong_thuc' | 'khoa_trung' | 'invalid_body' }
  | { loi: 'cot_la'; cot: string[] }
  | { loi: 'rev_lech'; rev: string | null; o: Record<string, string> | null }

/**
 * Phiên bản hợp đồng bundle mà server này đòi. Bundle xuất hằng
 * cùng tên (`src/agent/chuyenDoiHeadless.ts`); `kiemBundle` từ chối bundle
 * thiếu hằng hay lệch số. Tăng CÙNG LÚC hai bên khi đổi hợp đồng theo cách
 * tên hàm không phản ánh (thêm trường meta, đổi ngữ nghĩa). Test
 * `agentApi.test.ts` ghim hai số bằng nhau và ghim `PHIEN_BAN_MONG_DOI` của
 * smoke script.
 */
export const PHIEN_BAN_CHUYEN_DOI = 4

/** Tên mọi hàm trong hợp đồng trên — dùng để kiểm hình dạng bundle lúc nạp
 *  (`server/src/index.ts`). Giữ ĐỒNG BỘ với `BoChuyenDoi`: bundle là file .mjs
 *  build riêng, nạp qua `await import(<url runtime>)` nên kiểu suy ra `any`,
 *  `tsc` không tự đối chiếu được nội dung mảng này với interface — hai dòng
 *  dưới (`ThieuTen`/`_phuDu`) là gate bù lại: quên thêm tên nào vào mảng khi
 *  `BoChuyenDoi` có hàm mới thì dòng `_phuDu` đỏ NGAY lúc biên dịch. Thiếu
 *  ĐÚNG MỘT tên thì lỗi nêu thẳng tên đó (`Type 'true' is not assignable to
 *  type '"docDanhSachNhom"'`); thiếu từ hai tên trở lên thì lỗi co về tên alias
 *  (`... to type 'ThieuTen'`) — lúc đó phải tự đối chiếu mảng với interface.
 *  Chiều ngược lại (tên lạ/gõ sai trong mảng) do `satisfies` bên dưới bắt.
 *
 *  ĐỪNG "dọn" `_phuDu` thành `declare const`: khi đó không còn phép gán nào để
 *  `tsc` đối chiếu và gate CHẾT ÂM THẦM (vẫn biên dịch xanh khi thiếu tên).
 *  `void _phuDu` cũng không thừa — `noUnusedLocals` không miễn trừ prefix `_`
 *  cho biến local, bỏ dòng đó là TS6133. */
export const TEN_HAM_CHUYEN_DOI = [
  'markdownToBlocks', 'docMarkdownTuUpdate', 'docLoaiMatMat', 'suaNoiDungUpdate',
  'docDanhSachTrang', 'docDanhSachNhom', 'taoTrangUpdate', 'suaMetaUpdate', 'createId',
  'docTextTuUpdate', 'normalizeForSearch', 'thayDubtrackUpdate', 'docThamChieuFile', 'docDuLieuLongTieng',
  'docBangUpdate', 'suaHangBangUpdate',
] as const satisfies readonly TenHamChuyenDoi[]

/** Chỉ các khoá là HÀM của `BoChuyenDoi` — hằng `PHIEN_BAN_CHUYEN_DOI` được
 *  `kiemBundle` đối chiếu riêng, không nằm trong mảng tên hàm. */
type TenHamChuyenDoi = {
  [K in keyof BoChuyenDoi]: BoChuyenDoi[K] extends (...a: never[]) => unknown ? K : never
}[keyof BoChuyenDoi]
type ThieuTen = Exclude<TenHamChuyenDoi, (typeof TEN_HAM_CHUYEN_DOI)[number]>
const _phuDu: [ThieuTen] extends [never] ? true : ThieuTen = true
void _phuDu

/**
 * Tên mọi trường tham số `thayDoi` của `suaMetaUpdate` chấp nhận — gate KIỂU
 * cùng khuôn `TEN_HAM_CHUYEN_DOI`/`_phuDu` ở trên, áp cho HÌNH DẠNG THAM SỐ
 * thay vì tên hàm. `PHIEN_BAN_CHUYEN_DOI` chỉ ghim BẰNG NHAU,
 * không tự ép TĂNG khi hợp đồng đổi theo cách tên hàm không phản ánh — thêm
 * một trường mới vào `thayDoi` (như `tomTat`) mà
 * QUÊN tăng `PHIEN_BAN_CHUYEN_DOI` thì một bundle CŨ (thiếu trường) vẫn qua
 * `kiemBundle` sạch, PATCH 200 nhưng trường mới lặng lẽ không ghi.
 *
 * ĐỔI MẢNG NÀY (thêm/bớt một trường) NGHĨA LÀ PHẢI TĂNG `PHIEN_BAN_CHUYEN_DOI`
 * CÙNG LÚC — `agentApi.test.ts` ghim mảng này bằng snapshot, đọc comment đó
 * trước khi sửa.
 */
export const TRUONG_THAY_DOI_SUA_META = [
  'title', 'icon', 'trangThaiBai', 'seo', 'dichPhatHanh', 'ghiChuPhatHanh', 'tomTat', 'lienKet', 'nhan',
  'henDang', 'ngonNguGoc',
] as const satisfies readonly (keyof ThamSoThayDoiSuaMeta)[]

/** Tham số thứ ba (`thayDoi`) của `suaMetaUpdate` — tách riêng để lấy `keyof` được. */
type ThamSoThayDoiSuaMeta = Parameters<BoChuyenDoi['suaMetaUpdate']>[2]
type ThieuTruongThayDoi = Exclude<keyof ThamSoThayDoiSuaMeta, (typeof TRUONG_THAY_DOI_SUA_META)[number]>
const _phuDuThayDoi: [ThieuTruongThayDoi] extends [never] ? true : ThieuTruongThayDoi = true
void _phuDuThayDoi

/**
 * Kiểm hình dạng bundle vừa `import()` (kiểu suy ra `any`, `server/tsconfig`
 * không phủ `src/` nên không có tầng kiểu nào đối chiếu). Ném với thông điệp
 * nêu đích danh thứ thiếu/lệch để một bundle cũ chết NGAY lúc khởi động, thay
 * vì 500 mù mờ (thiếu hàm) hay 200-mà-mất-trường (thiếu phiên bản) ở lượt gọi
 * đầu tiên nhiều ngày sau khi deploy.
 */
export function kiemBundle(nap: unknown): BoChuyenDoi {
  if (typeof nap !== 'object' || nap === null) throw new Error('bundle is not a module object')
  const o = nap as Record<string, unknown>
  const thieu = TEN_HAM_CHUYEN_DOI.filter((ten) => typeof o[ten] !== 'function')
  if (thieu.length > 0) throw new Error(`bundle is missing functions: ${thieu.join(', ')}`)
  const pb = o.PHIEN_BAN_CHUYEN_DOI
  if (pb !== PHIEN_BAN_CHUYEN_DOI) {
    throw new Error(
      `bundle contract version mismatch: the bundle's PHIEN_BAN_CHUYEN_DOI = ${String(pb)}, the server requires ${PHIEN_BAN_CHUYEN_DOI} — run npm run build:agent, then redeploy and restart the server`,
    )
  }
  return nap as BoChuyenDoi
}

interface KetNoiTrucTiep {
  document: Y.Doc | null
  transact(fn: (doc: Y.Doc) => void): Promise<void>
  disconnect(): Promise<void>
}

export interface CollabTrucTiep {
  /** `context` đi tới hook `store` qua `lastContext` (xem `NguCanhTrucTiep`). */
  openDirectConnection(documentName: string, context?: NguCanhTrucTiep): Promise<KetNoiTrucTiep>
  /** Doc đang nạp trong RAM của chính instance này — đường đọc soi vào đây
   *  trước khi hỏi Postgres, để không phải mở (và do đó ghi) doc. */
  documents: Map<string, Y.Doc>
}

/** Bề mặt hẹp của `Db` mà nhóm route này cần: đọc doc cho đường đọc thuần,
 *  mốc sửa đổi để XÁC NHẬN một lượt ghi thật sự đã xuống Postgres, và ba hàm
 *  role/task cho lượt đọc `?taskId=` của worker (GET /api/agent/pages/:id). */
export interface AgentDb extends Pick<Db, 'docNguoiDung' | 'layChuTask' | 'layTask'> {
  fetchDocument(name: string): Promise<Uint8Array | null>
  fetchDocumentUpdatedAt(name: string): Promise<Date | null>
  /** Mốc sửa đổi của NHIỀU document trong một truy vấn — dùng bởi tìm toàn văn
   *  (`timToanVan.ts`) để gộp N lời gọi tuần tự thành một round-trip mỗi
   *  request. Xem docstring gốc ở `Db.fetchDocumentsUpdatedAt` (`db.ts`). */
  fetchDocumentsUpdatedAt(names: string[]): Promise<Map<string, Date>>
}

export interface AgentDeps {
  collab: CollabTrucTiep
  db: AgentDb
  /**
   * Bộ chuyển đổi, hoặc `null` khi bundle chưa/không nạp được.
   *
   * Là HÀM chứ không phải giá trị vì `server/src/index.ts` dựng app và mở cổng
   * REST TRƯỚC khi nạp xong bundle 15 MB — `/api/health`, `/p/*` và
   * `/api/public/doc/*` không có lý do gì phải chờ nhóm route agent.
   */
  layChuyenDoi: () => BoChuyenDoi | null
  /**
   * Lý do bundle CHƯA sẵn sàng, hoặc `null`. `layChuyenDoi() === null` gộp hai
   * trạng thái: "còn đang nạp"
   * (chờ vài giây là xong) và "bundle lệch/hỏng, chờ vô ích — phải
   * build lại bundle" — MCP/CI không phân biệt được nên luôn khuyên "thử lại
   * sau vài giây" kể cả khi đó là lời khuyên sai. `null` = còn đang nạp (hoặc
   * nạp thành công, xem `layChuyenDoi`); chuỗi = lượt nạp ĐÃ XONG và lỗi, giữ
   * `err.message` của lần `kiemBundle` ném gần nhất — không phải `Error` sống,
   * `index.ts` mở cổng REST TRƯỚC khi bundle nạp xong nên đây cũng là HÀM.
   */
  layLyDoBundle: () => string | null
}

/** Mã lỗi JSON của nhóm route này — union để một lỗi gõ thành lỗi biên dịch
 *  chứ không thành một mã lỗi mới im lặng. */
type MaLoi =
  | 'invalid_body'
  | 'not_found'
  | 'payload_too_large'
  | 'khong_phai_trang_wiki'
  | 'trang_nguon_chi_append'
  | 'lossy_overwrite'
  | 'store_failed'
  | 'agent_unavailable'
  | 'khong_co_bang'
  | 'tieu_de_trung'
  | 'bang_khong_chuan'
  | 'bang_co_cong_thuc'
  | 'cot_la'
  | 'khoa_trung'
  | 'rev_lech'
  | 'o_cong_thuc'

const TRAN_MARKDOWN_BYTES = 1024 * 1024
export const TRAN_TITLE = 200
/** Trần độ dài `q` của `/search`, đếm `String.length` trên chuỗi thô. */
export const TRAN_Q = 200
/** Icon là một emoji — trần rộng gấp mấy lần vẫn còn chật với mọi emoji ghép. */
const TRAN_ICON = 16
/** Khớp trần id của `createId` (xem DOC_NAME_RE trong collab.ts). `export`
 *  để `mcp/server.test.ts` đối chiếu bản chép tay `TRAN_MCP`. */
export const TRAN_CATEGORY = 64
/** Cap of a table cell and of the row key on `/bang`. Exported so `mcp/server.test.ts`
 *  can compare it to the hand copy in `TRAN_MCP`. */
export const TRAN_O_BANG = 2000

// Mirror trần SEO của src/collab/baiBlog.ts — xem ghi chú trùng lặp có chủ đích
// ở TrangThaiBaiServer phía trên.
//
// `export` KHÔNG phải vì route nào cần: chúng được xuất để `agentApi.test.ts`
// đối chiếu từng con số với bản client, đúng khuôn gate "trần hai tầng" của
// `cauHinhCot.test.ts`. `npm run typecheck` KHÔNG phủ `server/`, nên không có
// gì khác ép hai tầng khai cùng số — nới trần ở client mà quên ở đây thì người
// dùng gõ đủ 90 ký tự trong panel rồi worker PATCH lại đúng giá trị đó bị 400,
// không log nào chỉ ra thủ phạm là hằng số cứng bên này.
export const TRAN_SEO_TITLE = 70
export const TRAN_SEO_MO_TA = 200
export const TRAN_SEO_MANG = 10
export const TRAN_SEO_MUC = 50
export const DANH_SACH_TRANG_THAI: readonly TrangThaiBaiServer[] = [
  'y_tuong', 'dang_viet', 'san_sang', 'dang_dang', 'da_dang', 'loi_dang', 'go_dang', 'da_go',
]
const laTrangThai = (v: unknown): v is TrangThaiBaiServer =>
  typeof v === 'string' && (DANH_SACH_TRANG_THAI as readonly string[]).includes(v)
/** Mirror `kiemTraSeoBai` — chuỗi rỗng HỢP LỆ cho title/description (chỉ kiểm
 *  trần, không kiểm rỗng); `serializeSeoBai` phía bundle tự bỏ field rỗng khi
 *  ghi. KHÔNG dùng `chuoiHopLe` (đòi `length > 0`) — hàm đó thiết kế cho
 *  icon/categoryId, nơi chuỗi rỗng vô nghĩa. */
const chuoiSeoHopLe = (v: unknown, tran: number): boolean =>
  v === undefined || (typeof v === 'string' && v.length <= tran)
/** Mirror `kiemTraSeoBai` — phần tử mảng tags/tuKhoa KHÔNG được rỗng (khác
 *  title/description ở trên): client trả lỗi "không được có mục rỗng". */
const mangSeoHopLe = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= TRAN_SEO_MANG &&
  v.every((m): m is string => typeof m === 'string' && m.length > 0 && m.length <= TRAN_SEO_MUC)

// Mirror trần + regex đích phát hành và ghi chú (src/collab/baiBlog.ts) —
// cùng lý do `export` như bốn trần SEO ở trên: agentApi.test.ts đối chiếu.
export const TRAN_DICH_MANG = 10
export const TRAN_DICH_MUC = 50
export const DANG_TEN_DICH = /^[a-z0-9][a-z0-9-]*$/
export const TRAN_GHI_CHU_PHAT_HANH = 500
/** Mirror `kiemTraDichPhatHanh`: mảng ≤ 10 tên hợp lệ, không trùng. Mảng RỖNG
 *  hợp lệ (= gỡ field, bundle xoá khi rỗng — cùng ngữ nghĩa `seo: {}`). */
const dichHopLe = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= TRAN_DICH_MANG
  && v.every((m): m is string =>
    typeof m === 'string' && m.length > 0 && m.length <= TRAN_DICH_MUC && DANG_TEN_DICH.test(m))
  && new Set(v).size === v.length
/** Chuỗi rỗng hợp lệ (= gỡ), chỉ kiểm trần — như title/description của seo. */
const ghiChuHopLe = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= TRAN_GHI_CHU_PHAT_HANH

// Mirror `laHenDang` (src/collab/baiBlog.ts) — `export` để agentApi.test.ts chạy
// cùng một bộ mẫu qua hai bản. Chỉ nhận UTC đuôi `Z` là lựa chọn của hợp đồng (một
// dạng duy nhất), không phải do Go: `time.Parse(RFC3339)` vẫn đọc được `+07:00`.
// Ngày không có thật (`02-30`, giờ `24`) thì Go từ chối, mà `Date.parse` lại cuộn
// sang ngày khác, nên phải so lại qua `toISOString`.
export const DANG_HEN_DANG = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/
export const henDangHopLe = (v: unknown): v is string =>
  typeof v === 'string' && DANG_HEN_DANG.test(v) && Number.isFinite(Date.parse(v))
  && new Date(v).toISOString().slice(0, 19) === v.slice(0, 19)
const ngonNguGocHopLe = (v: unknown): v is 'vi' | 'en' => v === 'vi' || v === 'en'

// Mirror trần + chuẩn hoá tóm tắt (src/collab/tomTat.ts) — cùng
// lý do `export` như các trần trên: agentApi.test.ts đối chiếu.
export const TRAN_TOM_TAT = 200
/** Mirror `chuanHoaTomTat` phần gộp: trim + mọi run khoảng trắng/xuống dòng
 *  thành MỘT dấu cách. KHÔNG cắt — server trả 400 khi quá trần thay vì cắt
 *  ngầm (agent phải biết mình gửi quá dài). Trả `''` khi toàn khoảng trắng. */
const chuanHoaTomTatServer = (s: string): string => s.replace(/\s+/g, ' ').trim()
/** Chuỗi (kể cả rỗng — PATCH coi rỗng là gỡ) mà SAU chuẩn hoá ≤ trần. */
const tomTatHopLe = (v: unknown): v is string =>
  typeof v === 'string' && chuanHoaTomTatServer(v).length <= TRAN_TOM_TAT

// Mirror trần nhãn (src/collab/nhan.ts, A2) — cùng lý do `export` như các trần
// trên: agentApi.test.ts đối chiếu con số.
export const TRAN_NHAN_MANG = 20
export const TRAN_NHAN_MUC = 40
const chuanHoaMotNhan = (s: string): string => s.trim().replace(/\s+/g, ' ')
/** Mirror `khoaNhan`: khoá so trùng — hạ hoa/thường, KHÔNG bỏ dấu. Dùng chung
 *  cho validate body lẫn lọc `?nhan=` để hai chỗ không lệch nhau. */
const khoaNhan = (s: string): string => chuanHoaMotNhan(s).toLowerCase()
/** Nhãn hệ thống đánh dấu trang do agent sở hữu. So bằng
 *  `khoaNhan` nên `Wiki`/`WIKI` đều tính. Chỉ `PUT .../content` nhìn nhãn này;
 *  `append` và `POST` không. Mirror `coNhan(trang, 'wiki')` (src/collab/nhan.ts)
 *  — server không import được `src/`. */
export const NHAN_WIKI = 'wiki'
/** So bằng `khoaNhan` CẢ HAI PHÍA: đổi hằng thành `'Wiki'` thì guard vẫn khớp
 *  thay vì im lặng 403 mọi trang. */
const laTrangWiki = (meta: Pick<TrangMeta, 'nhan'>): boolean =>
  (meta.nhan ?? []).some((n) => khoaNhan(n) === khoaNhan(NHAN_WIKI))
/** Nhãn hệ thống của trang NGUỒN THÔ: tạo một lần rồi chỉ append.
 *  `PUT .../content` bị 403 `trang_nguon_chi_append` bất kể có `wiki` hay có
 *  `chapNhanGhiDe` — cờ đó nói "tôi biết đây là trang của người", không nói
 *  "tôi muốn viết lại lịch sử nguồn". So `khoaNhan` hai phía như `NHAN_WIKI`. */
export const NHAN_NGUON = 'nguon'
const laTrangNguon = (meta: Pick<TrangMeta, 'nhan'>): boolean =>
  (meta.nhan ?? []).some((n) => khoaNhan(n) === khoaNhan(NHAN_NGUON))
/** Quyết định gate ghi đè cho `replace` từ một meta — dùng CẢ ở gate sớm lẫn
 *  gate trong transact để hai chỗ không lệch luật. `null` = được ghi. */
const gateGhiDe = (
  meta: Pick<TrangMeta, 'nhan'>, chapNhanGhiDe: boolean,
): { ma: MaLoi; nhan: string[] } | null => {
  // `nguon` đứng trước `wiki`: trang ["nguon","wiki"] phải nghe "đây là nguồn,
  // chỉ append" chứ không phải "bạn không sở hữu" — và không cờ nào mở được.
  if (laTrangNguon(meta)) return { ma: 'trang_nguon_chi_append', nhan: meta.nhan ?? [] }
  if (!chapNhanGhiDe && !laTrangWiki(meta)) return { ma: 'khong_phai_trang_wiki', nhan: meta.nhan ?? [] }
  return null
}
/** Nhãn do HỆ THỐNG mang nghĩa, không phải nhãn tự do của người: `wiki` mở
 *  quyền ghi đè (`laTrangWiki`), `nguon` đánh dấu trang nguồn đã ingest. Agent
 *  tự thêm một trong hai là hành vi đáng ghi nhật ký — xem route PATCH. Lưu ở
 *  dạng đã `khoaNhan` để so trực tiếp với nhãn người gửi. */
const NHAN_HE_THONG: readonly string[] = [khoaNhan(NHAN_WIKI), khoaNhan(NHAN_NGUON)]
/** Khác biệt nhãn HỆ THỐNG giữa hai mảng (so `khoaNhan`): thêm gì, có gỡ
 *  `nguon` không. `moi === null` = gỡ hết. Dùng cho gate và warn của PATCH. */
const doiNhanHeThong = (
  cu: Pick<TrangMeta, 'nhan'>, moi: string[] | null,
): { them: string[]; goNguon: boolean } => {
  const kCu = new Set((cu.nhan ?? []).map(khoaNhan))
  const moiMang = moi ?? []
  const kMoi = new Set(moiMang.map(khoaNhan))
  // `them` giữ NHÃN GỐC (không hạ hoa/thường) — warn phải hiện đúng chuỗi
  // agent gửi (vd `Nguon`), so trùng vẫn qua `khoaNhan` như luật gate.
  const them = moiMang.filter((n) => !kCu.has(khoaNhan(n)) && NHAN_HE_THONG.includes(khoaNhan(n)))
  const goNguon = kCu.has(khoaNhan(NHAN_NGUON)) && !kMoi.has(khoaNhan(NHAN_NGUON))
  return { them, goNguon }
}
/** Gate `PATCH nhan`: trang chưa `wiki` mà tự thêm nhãn hệ
 *  thống là tự cấp quyền ghi đè; gỡ `nguon` là phá append-only. Cả hai cần
 *  `chapNhanGhiDe: true` tường minh (đường có warn). `luu-tru`, nhãn tự do,
 *  gỡ `wiki`, và trang `wiki` thêm `nguon` không qua gate. `null` = được ghi. */
const gateSuaNhan = (
  cu: Pick<TrangMeta, 'nhan'>, moi: string[] | null, chapNhanGhiDe: boolean,
): { ma: MaLoi; nhan: string[] } | null => {
  if (chapNhanGhiDe) return null
  const { them, goNguon } = doiNhanHeThong(cu, moi)
  if (goNguon) return { ma: 'trang_nguon_chi_append', nhan: cu.nhan ?? [] }
  if (them.length > 0 && !laTrangWiki(cu)) return { ma: 'khong_phai_trang_wiki', nhan: cu.nhan ?? [] }
  return null
}
/** Mirror `kiemTraNhan`: mảng ≤ 20 chuỗi, mỗi mục sau trim/gộp khoảng trắng
 *  không rỗng và ≤ 40 ký tự, không trùng theo hoa/thường. Mảng RỖNG hợp lệ
 *  (= gỡ). Trả mảng ĐÃ chuẩn hoá để ghi, hoặc null khi hỏng. */
const nhanHopLe = (v: unknown): string[] | null => {
  if (!Array.isArray(v) || v.length > TRAN_NHAN_MANG) return null
  const ra: string[] = []
  const khoa = new Set<string>()
  for (const tho of v) {
    if (typeof tho !== 'string') return null
    const m = chuanHoaMotNhan(tho)
    if (m === '' || m.length > TRAN_NHAN_MUC) return null
    const k = khoaNhan(m)
    if (khoa.has(k)) return null
    khoa.add(k)
    ra.push(m)
  }
  return ra
}

/** Mirror `lienKetKhac` (`src/collab/lienKet.ts`) — server không import được
 *  từ `src/`, trùng lặp CÓ CHỦ ĐÍCH như các mirror khác trong file này. So hai
 *  tập id KHÔNG PHÂN BIỆT THỨ TỰ — dùng để quyết có đáng ghi lại `lienKet` hay
 *  không (đường dưới đây bỏ qua hẳn vòng ghi workspace khi tập không đổi). */
const lienKetKhac = (a: readonly string[] | undefined, b: readonly string[]): boolean => {
  const x = [...(a ?? [])].sort()
  const y = [...b].sort()
  if (x.length !== y.length) return true
  return x.some((v, i) => v !== y[i])
}

/**
 * Đọc state của một doc mà KHÔNG mở direct connection.
 *
 * Vì sao không dùng `openDirectConnection` cho đường đọc: `conn.disconnect()`
 * unload ngay và Hocuspocus không kiểm dirty, nên mỗi lượt gọi — kể cả đọc
 * thuần — kết thúc bằng một UPSERT row + bump `updated_at`. Hai hậu quả:
 *  1. GET đầu tiên của một user CHƯA từng có workspace doc TẠO ra row rỗng cho
 *     `<user>/workspace`, lật tín hiệu "chưa tồn tại" (`null`) mà
 *     `orphanGc.liveDocNames` dựa vào để BỎ QUA owner đó. Sau khi lật, mọi
 *     `<user>/page:*` không nằm trong workspace rỗng ấy và cũ hơn 30 ngày đủ
 *     điều kiện `deleteDocumentWithSnapshots` — xoá cả snapshot.
 *  2. Mọi lượt đọc reset đồng hồ GC 30 ngày, làm GC mù với rác thật.
 *
 * Doc đang mở trong RAM (client nào đó đang sync) là bản MỚI NHẤT — mới hơn
 * bản đã persist, vì store đi qua debounce — nên soi `documents` trước.
 */
export async function docUpdate(deps: AgentDeps, ten: string): Promise<Uint8Array | null> {
  const trongRam = deps.collab.documents.get(ten)
  if (trongRam !== undefined) return Y.encodeStateAsUpdate(trongRam)
  return await deps.db.fetchDocument(ten)
}

const laSong = (p: TrangMeta): boolean => p.deletedAt === undefined

/** Shape trả ra ngoài — cố ý KHÔNG lộ accent/cauHinhCot/deletedAt. */
function baoRa(p: TrangMeta) {
  return {
    id: p.id, title: p.title, order: p.order, createdAt: p.createdAt,
    ...(p.parentId !== undefined ? { parentId: p.parentId } : {}),
    ...(p.icon !== undefined ? { icon: p.icon } : {}),
    ...(p.categoryId !== undefined ? { categoryId: p.categoryId } : {}),
    ...(p.layout !== undefined ? { layout: p.layout } : {}),
    ...(p.trangThaiBai !== undefined ? { trangThaiBai: p.trangThaiBai } : {}),
    // seo đã được parseSeoBai của bundle lọc field lạ ở tầng đọc — trả nguyên.
    ...(p.seo !== undefined ? { seo: p.seo } : {}),
    ...(p.dichPhatHanh !== undefined ? { dichPhatHanh: p.dichPhatHanh } : {}),
    ...(p.ghiChuPhatHanh !== undefined ? { ghiChuPhatHanh: p.ghiChuPhatHanh } : {}),
    ...(p.tomTat !== undefined ? { tomTat: p.tomTat } : {}),
    ...(p.lienKet !== undefined ? { lienKet: p.lienKet } : {}),
    ...(p.nhan !== undefined ? { nhan: p.nhan } : {}),
    ...(p.henDang !== undefined ? { henDang: p.henDang } : {}),
    ...(p.henDangLoi === true ? { henDangLoi: true } : {}),
    ...(p.ngonNguGoc !== undefined ? { ngonNguGoc: p.ngonNguGoc } : {}),
  }
}

/**
 * Ghi vào một doc rồi XÁC NHẬN lượt ghi đã xuống Postgres.
 *
 * Vì sao phải xác nhận: `conn.disconnect()` gọi `storeDocumentHooks`, và
 * hàm đó bọc toàn bộ đường persist trong một catch chỉ `console.error` rồi
 * `return` — KHÔNG rethrow (@hocuspocus/server 4.4.0). Postgres đầy đĩa hay
 * pool cạn thì `disconnect()` vẫn resolve sạch sẽ và route trả 201/200,
 * trong khi không có gì được lưu. Doc còn nằm trong RAM nên mọi lượt GET sau
 * đó vẫn trả đúng nội dung — trang chỉ biến mất ở lần restart kế tiếp, không
 * còn dấu vết nào ngoài một dòng log.
 *
 * Mốc `updated_at` là tín hiệu rẻ nhất: `storeDocument` là UPSERT vô điều
 * kiện `SET updated_at = now()`, nên ghi thành công thì mốc LUÔN mới hơn, kể
 * cả khi nội dung doc không đổi.
 *
 * `fn` trả `false` = "gate trong transact từ chối, chưa ghi byte nào": kết
 * nối vẫn đóng như thường nhưng hook `store` được báo bỏ qua (xem
 * `NguCanhTrucTiep`) để lượt bị từ chối không bump `updated_at`; kết quả là `false` — nơi gọi phải kiểm cờ từ chối của mình TRƯỚC khi
 * đọc giá trị này như "store hỏng".
 */
export function taoGhiDoc(
  collab: CollabTrucTiep, db: AgentDb,
): (ten: string, fn: (d: Y.Doc) => void | false) => Promise<boolean> {
  return async (ten, fn) => {
    const truoc = await db.fetchDocumentUpdatedAt(ten)
    const nguCanh: NguCanhTrucTiep = { khongGhi: false }
    const conn = await collab.openDirectConnection(ten, nguCanh)
    try {
      if (conn.document === null) throw new Error(`direct connection không nạp được doc ${ten}`)
      await conn.transact((d) => {
        if (fn(d) === false) nguCanh.khongGhi = true
      })
    } finally {
      await conn.disconnect()
    }
    if (nguCanh.khongGhi) return false
    const sau = await db.fetchDocumentUpdatedAt(ten)
    if (sau === null) return false
    return truoc === null || sau.getTime() > truoc.getTime()
  }
}

const tenWs = (user: string) => `${user}/workspace`
const tenTrang = (user: string, id: string) => `${user}/page:${id}`

/** Meta a caller may add to a new page; the helper owns identity, order, parent and `lienKet`. */
export type ThemMetaTrangMoi = Omit<Partial<TrangMeta>, 'id' | 'title' | 'order' | 'createdAt' | 'parentId' | 'lienKet'>

/**
 * Creates a page: content first, meta second. The order is deliberate: a failure in between
 * leaves an ORPHAN page doc (nobody sees it, orphanGc collects it) rather than an empty page in
 * the user's sidebar that no agent route can delete, one more per agent retry.
 * `blocks: null` creates the page without content.
 */
export async function taoTrangMoi(
  ghiDoc: ReturnType<typeof taoGhiDoc>, chuyenDoi: BoChuyenDoi, username: string,
  vao: { title: string; parentId?: string; blocks: unknown[] | null; them?: ThemMetaTrangMoi },
): Promise<{ id: string } | { loi: 'store_failed' | 'cha_khong_ton_tai' }> {
  const { title, parentId, blocks, them } = vao
  const id = chuyenDoi.createId()
  let lienKet: string[] = []
  if (blocks !== null) {
    const oke = await ghiDoc(tenTrang(username, id), (d) => {
      Y.applyUpdate(d, chuyenDoi.suaNoiDungUpdate(Y.encodeStateAsUpdate(d), blocks, 'replace'))
      // Chỉ mục liên kết — cùng scanner với đường
      // công khai; tính trong transact để đọc đúng doc vừa ghi.
      lienKet = pageIdTrongDoc(d)
    })
    if (!oke) return { loi: 'store_failed' }
  }

  let chaKhongTonTai = false
  const okeMeta = await ghiDoc(tenWs(username), (d) => {
    // Đọc + quyết + ghi trong CÙNG transact (toàn bộ đồng bộ) — không có
    // await chen giữa nên trạng thái không đổi dưới chân mình.
    const hienTai = Y.encodeStateAsUpdate(d)
    const song = chuyenDoi.docDanhSachTrang(hienTai).filter(laSong)
    if (parentId !== undefined && !song.some((p) => p.id === parentId)) {
      chaKhongTonTai = true
      return false
    }
    const order = song.filter((p) => p.parentId === parentId).length
    Y.applyUpdate(d, chuyenDoi.taoTrangUpdate(hienTai, {
      ...them,
      id, title, order, createdAt: new Date().toISOString(),
      ...(parentId !== undefined ? { parentId } : {}),
      ...(lienKet.length > 0 ? { lienKet } : {}),
    }))
  })
  if (chaKhongTonTai) return { loi: 'cha_khong_ton_tai' }
  if (!okeMeta) return { loi: 'store_failed' }
  return { id }
}

export function registerAgentRoutes(app: Hono<Env>, deps: AgentDeps): void {
  const { collab, db } = deps
  const ghiDoc = taoGhiDoc(collab, db)

  const danhSachSong = async (user: string): Promise<TrangMeta[]> => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return []
    const update = await docUpdate(deps, tenWs(user))
    if (update === null) return []
    return chuyenDoi.docDanhSachTrang(update).filter(laSong)
  }

  // `agent_unavailable` MANG THÊM `lyDo`: middleware bên dưới là
  // điểm duy nhất mọi request /api/agent/* THẬT SỰ đi qua khi bundle chưa nạp
  // (chặn TRƯỚC handler), nhưng các `if (chuyenDoi === null) return loi(c,
  // 'agent_unavailable', 503)` rải trong từng route (giữ để TS thu hẹp kiểu)
  // đi qua CÙNG hàm này, nên gộp một chỗ thay vì sửa từng nơi.
  const loi = (c: Context<Env>, ma: MaLoi, status: 400 | 403 | 404 | 409 | 412 | 413 | 503) =>
    c.json(ma === 'agent_unavailable' ? { error: ma, lyDo: deps.layLyDoBundle() } : { error: ma }, status)

  // Cache text sống cùng app (một instance / một tiến trình). `layChuyenDoi`
  // truyền HÀM vì bundle nạp sau khi app dựng — xem `AgentDeps`.
  const boTim = taoBoTimToanVan({ db: deps.db, collab: deps.collab, layChuyenDoi: deps.layChuyenDoi })

  /** Chặn sớm khi bundle chưa nạp được: nhóm route vẫn tồn tại (và vẫn qua
   *  bearer) nhưng trả 503 tường minh — 404 sẽ bị agent đọc thành "id sai". */
  app.use('/api/agent/*', async (c, next) => {
    if (deps.layChuyenDoi() === null) return loi(c as Context<Env>, 'agent_unavailable', 503)
    await next()
  })

  app.get('/api/agent/pages', async (c) => {
    const pages = await danhSachSong(c.get('username'))
    // Lọc theo nhãn (A2): không phân biệt hoa/thường, KHÔNG bỏ dấu — cùng
    // luật `khoaNhan` bên app. Query rỗng/vắng = không lọc. Lọc trên danh
    // sách PHẲNG: trang cha không mang nhãn thì vắng mặt, `parentId` của con
    // có thể trỏ ra ngoài kết quả (docs đã ghi).
    const nhan = c.req.query('nhan')
    const k = nhan === undefined ? '' : khoaNhan(nhan)
    const ketQua = k === ''
      ? pages
      : pages.filter((p) => p.nhan?.some((n) => khoaNhan(n) === k) === true)
    return c.json({ pages: ketQua.map(baoRa) })
  })

  // Đọc-chỉ, dùng để ánh xạ TÊN nhóm ("Blog") sang categoryId phía agent gọi
  // ngoài. Workspace chưa có doc → user mới chưa từng mở app, không phải lỗi.
  app.get('/api/agent/categories', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const update = await docUpdate(deps, tenWs(c.get('username')))
    if (update === null) return c.json({ categories: [] })
    // Whitelist field như `baoRa()` của đường trang: field mới thêm vào
    // NhomMeta/CategoryMeta phía app sau này sẽ không tự rò ra API.
    return c.json({ categories: chuyenDoi.docDanhSachNhom(update).map(({ id, name, order }) => ({ id, name, order })) })
  })

  app.get('/api/agent/search', async (c) => {
    const q = c.req.query('q') ?? ''
    if (q.trim() === '') return loi(c, 'invalid_body', 400)
    // Trần độ dài kiểm TRƯỚC hai nhánh — thay đổi duy nhất của nhánh cũ
    // (hợp đồng cho phép: "`q` dài hơn 200 ký tự → 400").
    if (q.length > TRAN_Q) return loi(c, 'invalid_body', 400)
    if (c.req.query('noiDung') !== '1') {
      // Nhánh cũ — GIỮ NGUYÊN VĂN (hợp đồng: thiếu `noiDung` không đổi một byte).
      // Chuẩn hoá hoa/thường hai phía; dấu thì KHÔNG chuẩn hoá (tìm
      // "ke hoach" cố ý không khớp "Kế Hoạch").
      const chuan = q.toLowerCase()
      const pages = await danhSachSong(c.get('username'))
      return c.json({ pages: pages.filter((p) => p.title.toLowerCase().includes(chuan)).map(baoRa) })
    }
    // Nhánh toàn văn: bỏ dấu hai phía bằng normalizeForSearch của bundle.
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const qChuan = chuyenDoi.normalizeForSearch(q).trim()
    if (qChuan === '') return loi(c, 'invalid_body', 400)
    const username = c.get('username')
    let ketQua
    try {
      ketQua = await boTim.tim(username, await danhSachSong(username), qChuan)
    } catch (err) {
      // Nhánh này chạm Postgres ~2 lần MỖI TRANG (vs 1 lần cho cả request ở
      // nhánh cũ), nên một blip pool/restart gần như chắc chắn rơi vào đây.
      // Không có app.onError toàn cục (xem publicLinks.ts:319) → throw trần
      // thành 500 text/plain, mất vỏ JSON mà agent đang parse.
      console.error(`[agent] tìm toàn văn: truy vấn hỏng — ${String(err)}`)
      return loi(c, 'store_failed', 503)
    }
    return c.json({ pages: ketQua.map((r) => ({ ...baoRa(r.meta), trich: r.trich })) })
  })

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

  /** Chuỗi tuỳ chọn có trần độ dài. `false` = có mặt nhưng không hợp lệ. */
  const chuoiHopLe = (v: unknown, tran: number): boolean =>
    v === undefined || (typeof v === 'string' && v.length > 0 && v.length <= tran)

  const seoHopLe = (v: unknown): v is SeoTrang => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
    const o = v as Record<string, unknown>
    return chuoiSeoHopLe(o.title, TRAN_SEO_TITLE) && chuoiSeoHopLe(o.description, TRAN_SEO_MO_TA)
      && (o.tags === undefined || mangSeoHopLe(o.tags))
      && (o.tuKhoa === undefined || mangSeoHopLe(o.tuKhoa))
  }
  /** Lọc ĐÚNG 4 field hợp đồng trước khi đưa vào bundle — body là JSON ngoài.
   *
   *  Lớp phòng thủ THỨ HAI, không phải lớp duy nhất: `serializeSeoBai` phía
   *  bundle cũng chỉ ghi 4 field đó, nên key lạ không tới được CRDT kể cả khi
   *  hàm này spread thẳng. Đo bằng đột biến (`(s) => ({ ...s })`): suite vẫn
   *  xanh, đúng như dự đoán. Giữ vì nó chặn ngay tại biên HTTP thay vì trông
   *  vào hành vi của một module ở tầng khác, nhưng đừng mô tả nó như thứ duy
   *  nhất đứng giữa body JSON và Y.Doc. */
  const locSeo = (s: SeoTrang): SeoTrang => ({
    ...(s.title !== undefined ? { title: s.title } : {}),
    ...(s.description !== undefined ? { description: s.description } : {}),
    ...(s.tags !== undefined ? { tags: s.tags } : {}),
    ...(s.tuKhoa !== undefined ? { tuKhoa: s.tuKhoa } : {}),
  })

  app.post('/api/agent/pages', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const body = await docJson(c)
    if (body === null) return loi(c, 'invalid_body', 400)
    const {
      title, markdown, parentId, icon, categoryId, layout, trangThaiBai, seo, dichPhatHanh, ghiChuPhatHanh, nhan,
      tomTat, henDang, ngonNguGoc,
    } = body
    if (typeof title !== 'string' || title.length === 0 || title.length > TRAN_TITLE)
      return loi(c, 'invalid_body', 400)
    // Ba nhánh tách rời (không gộp qua vòng lặp) để TypeScript hẹp được kiểu
    // TRỰC TIẾP trên từng biến — hẹp qua biến trung gian của vòng lặp không lan
    // ngược về parentId/icon/categoryId, taoTrangUpdate bên dưới sẽ đỏ kiểu.
    if (parentId !== undefined && typeof parentId !== 'string') return loi(c, 'invalid_body', 400)
    if (!chuoiHopLe(icon, TRAN_ICON)) return loi(c, 'invalid_body', 400)
    if (!chuoiHopLe(categoryId, TRAN_CATEGORY)) return loi(c, 'invalid_body', 400)
    if (layout !== undefined && layout !== 'note' && layout !== 'doc')
      return loi(c, 'invalid_body', 400)
    if (trangThaiBai !== undefined && !laTrangThai(trangThaiBai)) return loi(c, 'invalid_body', 400)
    if (seo !== undefined && !seoHopLe(seo)) return loi(c, 'invalid_body', 400)
    if (dichPhatHanh !== undefined && !dichHopLe(dichPhatHanh)) return loi(c, 'invalid_body', 400)
    if (ghiChuPhatHanh !== undefined && !ghiChuHopLe(ghiChuPhatHanh)) return loi(c, 'invalid_body', 400)
    // POST không có nghĩa "gỡ": chuỗi rỗng/toàn khoảng trắng là body sai, không
    // phải "tạo trang chưa có tóm tắt" (muốn vậy thì bỏ trường đi).
    const tomTatSach = tomTat === undefined ? undefined : tomTatHopLe(tomTat) ? chuanHoaTomTatServer(tomTat) : null
    if (tomTatSach === null || tomTatSach === '') return loi(c, 'invalid_body', 400)
    // POST: null = vắng mặt (không có gì để gỡ trên trang chưa tồn tại).
    if (henDang != null && !henDangHopLe(henDang)) return loi(c, 'invalid_body', 400)
    if (ngonNguGoc != null && !ngonNguGocHopLe(ngonNguGoc)) return loi(c, 'invalid_body', 400)
    const nhanSach = nhan === undefined ? undefined : nhanHopLe(nhan)
    if (nhan !== undefined && nhanSach === null) return loi(c, 'invalid_body', 400)
    if (markdown !== undefined) {
      if (typeof markdown !== 'string') return loi(c, 'invalid_body', 400)
      if (Buffer.byteLength(markdown, 'utf8') > TRAN_MARKDOWN_BYTES)
        return loi(c, 'payload_too_large', 413)
    }
    // Convert TRƯỚC khi ghi meta — markdown hỏng thì fail sớm, không để lại trang rỗng.
    const blocks = markdown !== undefined ? chuyenDoi.markdownToBlocks(markdown) : null
    const username = c.get('username')
    // Kiểm cha tồn tại TRƯỚC mọi lượt ghi (đọc thuần, không tạo doc). Kiểm lại
    // lần nữa trong transact của taoTrangMoi để không hở race.
    if (parentId !== undefined && !(await danhSachSong(username)).some((p) => p.id === parentId))
      return loi(c, 'not_found', 404)

    const kq = await taoTrangMoi(ghiDoc, chuyenDoi, username, {
      title,
      ...(parentId !== undefined ? { parentId } : {}),
      blocks,
      them: {
        ...(icon !== undefined ? { icon: icon as string } : {}),
        ...(categoryId !== undefined ? { categoryId: categoryId as string } : {}),
        // 'note' là mặc định-bằng-vắng-mặt (quy ước client) — chỉ ghi 'doc'.
        ...(layout === 'doc' ? { layout: 'doc' as const } : {}),
        ...(trangThaiBai !== undefined ? { trangThaiBai: trangThaiBai as TrangThaiBaiServer } : {}),
        ...(seo !== undefined ? { seo: locSeo(seo as SeoTrang) } : {}),
        ...(dichPhatHanh !== undefined ? { dichPhatHanh: dichPhatHanh as string[] } : {}),
        ...(ghiChuPhatHanh !== undefined ? { ghiChuPhatHanh: ghiChuPhatHanh as string } : {}),
        ...(tomTatSach !== undefined ? { tomTat: tomTatSach } : {}),
        ...(henDang != null ? { henDang: henDang as string } : {}),
        ...(ngonNguGoc != null ? { ngonNguGoc: ngonNguGoc as 'vi' | 'en' } : {}),
        ...(nhanSach !== undefined && nhanSach !== null && nhanSach.length > 0 ? { nhan: nhanSach } : {}),
      },
    })
    if ('loi' in kq) return kq.loi === 'cha_khong_ton_tai' ? loi(c, 'not_found', 404) : loi(c, 'store_failed', 503)
    return c.json({ id: kq.id }, 201)
  })

  app.get('/api/agent/pages/:id', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    let username = c.get('username')
    const id = c.req.param('id')
    // The dub worker reads a user's page with the admin key: `?taskId=` of a
    // task the worker may still act for (`workerConLamDuoc`) on this very page
    // reads it as the task owner. Same rule as
    // `POST /api/files?taskId=`: any query that cannot be honoured is a 400,
    // never a silent fallback to the caller's own workspace.
    const taskId = c.req.query('taskId')
    if (taskId !== undefined) {
      const laAdmin = (await deps.db.docNguoiDung(username))?.role === 'admin'
      const chu = laAdmin && taskId !== '' ? await deps.db.layChuTask(taskId) : null
      const task = chu !== null ? await deps.db.layTask(chu.username, taskId) : null
      if (chu === null || task === null || !workerConLamDuoc(task) || task.pageId !== id) return loi(c, 'invalid_body', 400)
      username = chu.username
    }
    const meta = (await danhSachSong(username)).find((p) => p.id === id)
    if (meta === undefined) return loi(c, 'not_found', 404)
    const update = await docUpdate(deps, tenTrang(username, id))
    // Workspace của user để `@trang` ra `[Tên trang](?page=<id>)`. `meta` ở trên
    // đã tìm thấy nên workspace chắc chắn tồn tại; `?? undefined` chỉ để khớp
    // kiểu tham số tuỳ chọn của bundle.
    const wsUpdate = (await docUpdate(deps, tenWs(username))) ?? undefined
    // Trang chưa từng ghi nội dung → fragment rỗng (0 block) → bộ xuất
    // markdown dùng chung (exportBlocksToMarkdown, thư viện BlockNote lõi)
    // trả về đúng một dòng trống '\n' chứ không phải chuỗi rỗng. Chuẩn hoá về
    // '' ở đây — hợp đồng của route này là "chưa có nội dung → markdown rỗng".
    const raw = update === null ? '' : chuyenDoi.docMarkdownTuUpdate(update, wsUpdate)
    return c.json({
      meta: baoRa(meta),
      markdown: raw === '\n' ? '' : raw,
      // Thứ KHÔNG sống sót nếu ghi markdown này trở lại — xem gate 409 ở PUT.
      matMat: update === null ? [] : chuyenDoi.docLoaiMatMat(update),
    })
  })

  /** Trang SỐNG nhắc tới `:id` — đảo ngược `lienKet`, không mở doc nào.
   *  404 cho trang lạ/của user khác (khớp tiền lệ, không lộ tồn tại).
   *  Bỏ CHÍNH trang đó (trang tự trỏ mình) ở tầng HIỂN THỊ, giống
   *  `backlinksCua` bên app — `meta.lienKet` vẫn giữ nguyên id của nó. */
  app.get('/api/agent/pages/:id/backlinks', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const id = c.req.param('id')
    const song = await danhSachSong(c.get('username'))
    if (!song.some((p) => p.id === id)) return loi(c, 'not_found', 404)
    return c.json({
      pages: song.filter((p) => p.id !== id && p.lienKet?.includes(id) === true).map(baoRa),
    })
  })

  /** Chỉ mục là DẪN XUẤT: ghi meta hỏng thì nội dung vẫn là chân lý, người
   *  dùng mở trang là hook client tự chữa — báo thành công nội dung, chỉ log.
   *
   *  So `lienKetKhac` NGAY TRONG transact, không hoist ra ngoài rồi mới quyết
   *  định có gọi `ghiDoc(tenWs)` hay không: một snapshot đọc TRƯỚC lượt ghi
   *  (từng thử bằng biến `metaTruoc`) mở race giữa hai request cùng trang —
   *  cả hai đọc cùng `lienKet` cũ, request đổi TRƯỚC ghi xong thì request thứ
   *  hai so với snapshot cũ vẫn thấy "không đổi" và bỏ qua luôn vòng ghi
   *  workspace, đè mất cập nhật của chính nó. So trong transact luôn đọc
   *  `cu` TƯƠI ngay trước khi ghi nên không hở khe này. */
  const capNhatLienKet = async (
    chuyenDoi: BoChuyenDoi, username: string, id: string, lienKet: string[],
  ) => {
    const okeMeta = await ghiDoc(tenWs(username), (d) => {
      const hienTai = Y.encodeStateAsUpdate(d)
      const cu = chuyenDoi.docDanhSachTrang(hienTai).find((p) => p.id === id)?.lienKet
      if (!lienKetKhac(cu, lienKet)) return
      Y.applyUpdate(d, chuyenDoi.suaMetaUpdate(hienTai, id, { lienKet }))
    })
    if (!okeMeta) {
      console.warn(
        `[agent] Không cập nhật được lienKet cho trang ${tenTrang(username, id)} (workspace ${tenWs(username)}); hook client sẽ tự chữa.`,
      )
    }
  }

  /** Dùng chung cho append/replace: validate body, kiểm trang sống, ghi diff.
   *  `id` nhận từ ngoài (chứ không tự đọc `c.req.param`) vì `Context<Env>`
   *  chung cho cả hai route không mang literal path — param() sẽ rộng thành
   *  `string | undefined`; ở nơi gọi (app.post/app.put) path literal có sẵn
   *  nên `c.req.param('id')` ở đó vẫn hẹp đúng kiểu `string`. */
  const suaNoiDung = async (
    c: Context<Env>, id: string, cheDo: 'append' | 'replace',
  ) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const body = await docJson(c)
    const markdown = body?.markdown
    if (body === null || typeof markdown !== 'string') return loi(c, 'invalid_body', 400)
    // Markdown rỗng KHÔNG phải no-op: `markdownToBlocks('')` trả đúng một
    // paragraph rỗng, nên `replace` xoá sạch trang và `append` bồi thêm một
    // block trắng — cả hai đều trả 200 như thể mọi thứ bình thường. Một
    // template phía agent render rỗng vì biến `undefined` là đủ để mất trang.
    if (markdown.trim() === '') return loi(c, 'invalid_body', 400)
    if (Buffer.byteLength(markdown, 'utf8') > TRAN_MARKDOWN_BYTES)
      return loi(c, 'payload_too_large', 413)
    const username = c.get('username')
    const meta = (await danhSachSong(username)).find((p) => p.id === id)
    if (meta === undefined) return loi(c, 'not_found', 404)
    const ten = tenTrang(username, id)

    // Gate SỞ HỮU — chỉ cho `replace`, đứng TRƯỚC gate mất mát: lỗi "đây không
    // phải trang của bạn" phải nói trước lỗi "trang này có thứ markdown không
    // giữ được", vì cái sau chỉ có nghĩa khi cái trước đã qua. Trang của người
    // (không nhãn `wiki`) chỉ nhận `append`. Người gọi cố ý đè thì nói tường
    // minh bằng `chapNhanGhiDe: true` — kiểu boolean, chuỗi 'true' không tính,
    // cùng khuôn `chapNhanMatMat`. Body lỗi mang `nhan` hiện có để agent thấy
    // ngay trang đang mang nhãn gì mà không cần GET thêm.
    if (cheDo === 'replace') {
      const chan = gateGhiDe(meta, body.chapNhanGhiDe === true)
      if (chan !== null) return c.json({ error: chan.ma, nhan: chan.nhan }, 403)
    }

    // Gate mất mát — CHỈ cho `replace`. `append` không đọc lại nội dung cũ nên
    // không phá gì; còn `PUT .../content` là vòng "đọc ra markdown rồi ghi
    // markdown đó trở lại", và markdown không mang nổi công thức bảng,
    // callout, docHero, formQuestion… Người gọi muốn đè thật thì nói tường
    // minh bằng `chapNhanMatMat: true`. Đây là gate SỚM (trả lời nhanh, không
    // mở kết nối); gate quyết định nằm trong transact bên dưới.
    const kiemMatMat = cheDo === 'replace' && body.chapNhanMatMat !== true
    if (kiemMatMat) {
      const hienTai = await docUpdate(deps, ten)
      const matMat = hienTai === null ? [] : chuyenDoi.docLoaiMatMat(hienTai)
      if (matMat.length > 0) return c.json({ error: 'lossy_overwrite' satisfies MaLoi, matMat }, 409)
    }

    const blocks = chuyenDoi.markdownToBlocks(markdown)
    let lienKet: string[] = []
    // Gate trong transact: `meta` ở trên được chụp TRƯỚC ít nhất
    // một `await` (gate 409, mở direct connection), một PATCH đổi nhãn chen vào
    // đó làm gate sớm vô hiệu im lặng. Với `replace`, giữ một direct connection
    // tới workspace doc suốt lượt ghi để doc ấy chắc chắn nằm trong RAM — PATCH
    // xen giữa áp lên đúng instance này (Hocuspocus trả cùng Y.Doc cho mọi
    // direct connection cùng tên) — rồi đọc nhãn TƯƠI ngay trong callback đồng
    // bộ của transact trang, cùng lúc quyết và ghi. `append` không có gate nên
    // không mở gì thêm. Gate sớm phía trên vẫn giữ để trả lời nhanh.
    let biChan: { ma: MaLoi; nhan: string[] } | null = null
    let khongThay = false
    // Gate mất mát đọc lại TRONG transact: `d` chính là doc trang
    // sắp ghi, nên đây là bản tươi nhất — một lượt ghi khác chen giữa gate sớm
    // và đây (người dùng dán bảng công thức) không lọt. Đứng SAU gate sở hữu
    // để giữ thứ tự "sở hữu nói trước mất mát" như docs.
    let matMatLucGhi: string[] | null = null
    // Nhãn tươi tại thời điểm ghi — nguồn duy nhất cho warn phía dưới.
    let nhanLucGhi: string[] = []
    // Chỉ ĐỌC workspace (sở hữu/nhãn tươi) — `khongGhi` để `disconnect()` của
    // nó không bump `updated_at` workspace khi lượt ghi bị từ chối; có update
    // của người khác đang chờ thì hook store vẫn ghi (collab.ts `boQuaStore`).
    const wsConn = cheDo === 'replace' ? await collab.openDirectConnection(tenWs(username), { khongGhi: true }) : null
    let oke = false
    try {
      if (wsConn !== null && wsConn.document === null)
        throw new Error(`direct connection không nạp được doc ${tenWs(username)}`)
      // Trả `false` ở mọi nhánh từ chối: chưa ghi byte nào thì không bump
      // `updated_at` của doc trang (xem `taoGhiDoc`).
      oke = await ghiDoc(ten, (d) => {
        if (wsConn !== null) {
          const tuoi = chuyenDoi.docDanhSachTrang(Y.encodeStateAsUpdate(wsConn.document as Y.Doc))
            .filter(laSong).find((p) => p.id === id)
          if (tuoi === undefined) { khongThay = true; return false }
          const chan = gateGhiDe(tuoi, body.chapNhanGhiDe === true)
          if (chan !== null) { biChan = chan; return false }
          nhanLucGhi = tuoi.nhan ?? []
        }
        if (kiemMatMat) {
          const matMat = chuyenDoi.docLoaiMatMat(Y.encodeStateAsUpdate(d))
          if (matMat.length > 0) { matMatLucGhi = matMat; return false }
        }
        Y.applyUpdate(d, chuyenDoi.suaNoiDungUpdate(Y.encodeStateAsUpdate(d), blocks, cheDo))
        lienKet = pageIdTrongDoc(d)
      })
    } finally {
      if (wsConn !== null) await wsConn.disconnect()
    }
    if (khongThay) return loi(c, 'not_found', 404)
    if (biChan !== null) {
      const { ma, nhan } = biChan as { ma: MaLoi; nhan: string[] }
      return c.json({ error: ma, nhan }, 403)
    }
    if (matMatLucGhi !== null) return c.json({ error: 'lossy_overwrite' satisfies MaLoi, matMat: matMatLucGhi }, 409)
    if (!oke) return loi(c, 'store_failed', 503)
    // Đường đè tường minh phải để lại dấu vết ở server: lời dặn
    // "đừng tự bật cờ" chỉ nằm ở prompt. Đặt SAU lượt ghi thật và tính từ nhãn
    // TƯƠI (`nhanLucGhi`), không từ `meta` chụp sớm: request bị 403/409 không
    // ghi byte nào, log nó là dương tính giả làm loãng đúng nguồn tín hiệu này.
    // Không log khi trang vốn là wiki — cờ thừa vô hại.
    if (cheDo === 'replace' && body.chapNhanGhiDe === true && !laTrangWiki({ nhan: nhanLucGhi })) {
      console.warn(
        `[agent] chapNhanGhiDe: PUT đè trang không nhãn wiki ${id} (nhãn: ${JSON.stringify(nhanLucGhi)}) bởi ${username}`,
      )
    }
    await capNhatLienKet(chuyenDoi, username, id, lienKet)
    return c.json({})
  }

  app.post('/api/agent/pages/:id/append', (c) => suaNoiDung(c, c.req.param('id'), 'append'))
  app.put('/api/agent/pages/:id/content', (c) => suaNoiDung(c, c.req.param('id'), 'replace'))

  const tieuDeBangHopLe = (v: unknown): v is string =>
    typeof v === 'string' && v.trim() !== '' && v.length <= TRAN_TITLE

  /** Bundle error → JSON. `cot_la` carries the column name, `rev_lech` the rev and current cells. */
  const loiBang = (c: Context<Env>, kq: Extract<KetQuaSuaHang, { loi: unknown }>) => {
    switch (kq.loi) {
      case 'invalid_body': return loi(c, 'invalid_body', 400)
      case 'khong_co_bang': return loi(c, 'khong_co_bang', 404)
      case 'cot_la': return c.json({ error: 'cot_la' satisfies MaLoi, cot: kq.cot }, 409)
      case 'rev_lech': return c.json({ error: 'rev_lech' satisfies MaLoi, rev: kq.rev, o: kq.o }, 412)
      default: return loi(c, kq.loi, 409)
    }
  }

  app.get('/api/agent/pages/:id/bang', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const tieuDe = c.req.query('tieuDe')
    if (!tieuDeBangHopLe(tieuDe)) return loi(c, 'invalid_body', 400)
    const username = c.get('username')
    const id = c.req.param('id')
    if ((await danhSachSong(username)).find((p) => p.id === id) === undefined) return loi(c, 'not_found', 404)
    const update = await docUpdate(deps, tenTrang(username, id))
    // A page that never stored a document has no table; the bundle would read an
    // empty update as an unreadable page (`bang_khong_chuan`), which is a different fault.
    if (update === null) return loi(c, 'khong_co_bang', 404)
    const kq = chuyenDoi.docBangUpdate(update, tieuDe)
    if ('loi' in kq) return loi(c, kq.loi, kq.loi === 'khong_co_bang' ? 404 : 409)
    return c.json(kq)
  })

  app.patch('/api/agent/pages/:id/bang', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const body = await docJson(c)
    if (body === null) return loi(c, 'invalid_body', 400)
    const { tieuDe, khoa, o, ifMatch, xoa } = body
    if (!tieuDeBangHopLe(tieuDe)) return loi(c, 'invalid_body', 400)
    if (typeof khoa !== 'string' || khoa.normalize('NFC').trim() === '') return loi(c, 'invalid_body', 400)
    if (ifMatch !== undefined && typeof ifMatch !== 'string') return loi(c, 'invalid_body', 400)
    if (xoa !== undefined && typeof xoa !== 'boolean') return loi(c, 'invalid_body', 400)
    // An upsert without cells would append a row holding only the key, so it must
    // carry at least one cell; a delete must not carry any.
    if (xoa === true ? o !== undefined : o === undefined) return loi(c, 'invalid_body', 400)
    if (o !== undefined && (typeof o !== 'object' || o === null || Array.isArray(o)))
      return loi(c, 'invalid_body', 400)
    const cap = o === undefined ? [] : Object.entries(o)
    if (xoa !== true && cap.length === 0) return loi(c, 'invalid_body', 400)
    // The key becomes a cell of a new row, so it obeys the same cell rules as `o` values.
    // A lone `\r` is rejected too: the markdown export turns it into a line break that splits the table.
    const oCell = [khoa, ...cap.map(([, v]) => v)]
    if (oCell.some((v) => typeof v !== 'string' || v.length > TRAN_O_BANG || /[\r\n]/.test(v)))
      return loi(c, 'invalid_body', 400)
    // A leading `=` becomes a live formula in the app.
    if (oCell.some((v) => (v as string).trimStart().startsWith('='))) return loi(c, 'o_cong_thuc', 400)
    const oBang = o === undefined ? undefined : (Object.fromEntries(cap) as Record<string, string>)
    const yc: YeuCauSuaHang = {
      tieuDe, khoa,
      ...(oBang !== undefined ? { o: oBang } : {}),
      ...(ifMatch !== undefined ? { ifMatch } : {}),
      ...(xoa === true ? { xoa: true } : {}),
    }
    const username = c.get('username')
    const id = c.req.param('id')
    const meta = (await danhSachSong(username)).find((p) => p.id === id)
    if (meta === undefined) return loi(c, 'not_found', 404)
    // No `chapNhanGhiDe` on this route: the page belongs to the machine that
    // maintains it, never to a person who has not chosen that.
    const chan = gateGhiDe(meta, false)
    if (chan !== null) return c.json({ error: chan.ma, nhan: chan.nhan }, 403)
    const ten = tenTrang(username, id)
    if ((await docUpdate(deps, ten)) === null) return loi(c, 'khong_co_bang', 404)

    // Same TOCTOU shape as `suaNoiDung` replace: fresh labels and the table check
    // run inside the page transact, on the bytes about to be written.
    let biChan: { ma: MaLoi; nhan: string[] } | null = null
    let khongThay = false
    let ketLuan: KetQuaSuaHang | null = null
    let lienKet: string[] = []
    const wsConn = await collab.openDirectConnection(tenWs(username), { khongGhi: true })
    let oke = false
    try {
      if (wsConn.document === null)
        throw new Error(`direct connection không nạp được doc ${tenWs(username)}`)
      oke = await ghiDoc(ten, (d) => {
        const tuoi = chuyenDoi.docDanhSachTrang(Y.encodeStateAsUpdate(wsConn.document as Y.Doc))
          .filter(laSong).find((p) => p.id === id)
        if (tuoi === undefined) { khongThay = true; return false }
        const chanTuoi = gateGhiDe(tuoi, false)
        if (chanTuoi !== null) { biChan = chanTuoi; return false }
        const kq = chuyenDoi.suaHangBangUpdate(Y.encodeStateAsUpdate(d), yc)
        ketLuan = kq
        if ('loi' in kq || kq.update === null) return false
        Y.applyUpdate(d, kq.update)
        lienKet = pageIdTrongDoc(d)
      })
    } finally {
      await wsConn.disconnect()
    }
    if (khongThay) return loi(c, 'not_found', 404)
    if (biChan !== null) {
      const { ma, nhan } = biChan as { ma: MaLoi; nhan: string[] }
      return c.json({ error: ma, nhan }, 403)
    }
    const kq = ketLuan as KetQuaSuaHang | null
    if (kq === null) return loi(c, 'store_failed', 503)
    if ('loi' in kq) return loiBang(c, kq)
    // A no-op wrote no byte and is a success.
    if (kq.update === null) return c.json(kq.ketQua)
    if (!oke) return loi(c, 'store_failed', 503)
    await capNhatLienKet(chuyenDoi, username, id, lienKet)
    return c.json(kq.ketQua)
  })

  app.patch('/api/agent/pages/:id', async (c) => {
    const chuyenDoi = deps.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'agent_unavailable', 503)
    const body = await docJson(c)
    if (body === null) return loi(c, 'invalid_body', 400)
    const { title, icon, trangThaiBai, seo, dichPhatHanh, ghiChuPhatHanh, nhan, tomTat, henDang, ngonNguGoc } = body
    if (title === undefined && icon === undefined && trangThaiBai === undefined && seo === undefined
      && dichPhatHanh === undefined && ghiChuPhatHanh === undefined && nhan === undefined
      && tomTat === undefined && henDang === undefined && ngonNguGoc === undefined)
      return loi(c, 'invalid_body', 400)
    if (title !== undefined && (typeof title !== 'string' || title.length === 0 || title.length > TRAN_TITLE))
      return loi(c, 'invalid_body', 400)
    // `icon: null` là lệnh GỠ icon, hợp lệ; chuỗi thì phải trong trần.
    if (icon !== null && !chuoiHopLe(icon, TRAN_ICON)) return loi(c, 'invalid_body', 400)
    if (trangThaiBai !== undefined && trangThaiBai !== null && !laTrangThai(trangThaiBai))
      return loi(c, 'invalid_body', 400)
    if (seo !== undefined && seo !== null && !seoHopLe(seo)) return loi(c, 'invalid_body', 400)
    if (dichPhatHanh !== undefined && dichPhatHanh !== null && !dichHopLe(dichPhatHanh))
      return loi(c, 'invalid_body', 400)
    if (ghiChuPhatHanh !== undefined && ghiChuPhatHanh !== null && !ghiChuHopLe(ghiChuPhatHanh))
      return loi(c, 'invalid_body', 400)
    // `tomTat: null` gỡ; chuỗi thì chuẩn hoá rồi kiểm trần — rỗng sau chuẩn
    // hoá cũng là gỡ (quy ước "rỗng = xoá" của caller PATCH, khớp ghiChuPhatHanh;
    // doc API nói rõ để agent không gửi '' khi chỉ muốn giữ nguyên).
    if (tomTat !== undefined && tomTat !== null && !tomTatHopLe(tomTat)) return loi(c, 'invalid_body', 400)
    const tomTatSach: string | null | undefined =
      tomTat === undefined ? undefined
        : tomTat === null ? null
          : (() => { const s = chuanHoaTomTatServer(tomTat as string); return s === '' ? null : s })()
    if (henDang !== undefined && henDang !== null && !henDangHopLe(henDang)) return loi(c, 'invalid_body', 400)
    if (ngonNguGoc !== undefined && ngonNguGoc !== null && !ngonNguGocHopLe(ngonNguGoc))
      return loi(c, 'invalid_body', 400)
    const nhanSach = nhan === undefined || nhan === null ? nhan : nhanHopLe(nhan)
    if (nhan !== undefined && nhan !== null && nhanSach === null) return loi(c, 'invalid_body', 400)
    const username = c.get('username')
    const id = c.req.param('id')
    const metaTruoc = (await danhSachSong(username)).find((p) => p.id === id)
    if (metaTruoc === undefined) return loi(c, 'not_found', 404)
    let khongThay = false
    let biChan: { ma: MaLoi; nhan: string[] } | null = null
    let nhanTruocGhi: string[] | undefined
    const coCo = body.chapNhanGhiDe === true
    const oke = await ghiDoc(tenWs(username), (d) => {
      const hienTai = Y.encodeStateAsUpdate(d)
      const tuoi = chuyenDoi.docDanhSachTrang(hienTai).filter(laSong).find((p) => p.id === id)
      if (tuoi === undefined) { khongThay = true; return false }
      // Gate đọc meta TƯƠI trong chính transact ghi (cùng lớp gate ở `replace`):
      // `metaTruoc` phía trên chỉ để trả 404 sớm, không dùng để quyết quyền.
      // `return false` = từ chối, không bump `updated_at` (xem `taoGhiDoc`).
      if (nhanSach !== undefined) {
        const chan = gateSuaNhan(tuoi, nhanSach as string[] | null, coCo)
        if (chan !== null) { biChan = chan; return false }
        nhanTruocGhi = tuoi.nhan ?? []
      }
      Y.applyUpdate(d, chuyenDoi.suaMetaUpdate(hienTai, id, {
        ...(title !== undefined ? { title: title as string } : {}),
        ...(icon !== undefined ? { icon: icon as string | null } : {}),
        ...(trangThaiBai !== undefined
          ? { trangThaiBai: trangThaiBai as TrangThaiBaiServer | null } : {}),
        ...(seo !== undefined ? { seo: seo === null ? null : locSeo(seo as SeoTrang) } : {}),
        ...(dichPhatHanh !== undefined ? { dichPhatHanh: dichPhatHanh as string[] | null } : {}),
        ...(ghiChuPhatHanh !== undefined ? { ghiChuPhatHanh: ghiChuPhatHanh as string | null } : {}),
        ...(tomTatSach !== undefined ? { tomTat: tomTatSach } : {}),
        ...(nhanSach !== undefined ? { nhan: nhanSach as string[] | null } : {}),
        ...(henDang !== undefined ? { henDang: henDang as string | null } : {}),
        ...(ngonNguGoc !== undefined ? { ngonNguGoc: ngonNguGoc as 'vi' | 'en' | null } : {}),
      }))
    })
    if (khongThay) return loi(c, 'not_found', 404)
    if (biChan !== null) {
      const { ma, nhan } = biChan as { ma: MaLoi; nhan: string[] }
      return c.json({ error: ma, nhan }, 403)
    }
    if (!oke) return loi(c, 'store_failed', 503)
    // Dấu vết SAU lượt ghi thật (warn trước gate là dương tính giả). Hai loại: đường thoát tường minh (cờ đã mở gate), và trang wiki tự
    // thêm `nguon` (không qua gate nhưng vẫn là nhãn hệ thống, đáng biết).
    if (nhanSach !== undefined && nhanTruocGhi !== undefined) {
      const them = doiNhanHeThong({ nhan: nhanTruocGhi }, nhanSach as string[] | null).them
      const quaCo = coCo && gateSuaNhan({ nhan: nhanTruocGhi }, nhanSach as string[] | null, false) !== null
      if (quaCo) {
        console.warn(
          `[agent] chapNhanGhiDe: PATCH nhan trang ${id} (nhãn cũ: ${JSON.stringify(nhanTruocGhi)} → mới: ${JSON.stringify(nhanSach)}) bởi ${username}`,
        )
      } else if (them.length > 0) {
        // Chỉ còn một ca tới được đây: trang ĐANG là wiki tự thêm `nguon` (không
        // qua gate). `goNguon` không thể xảy ra ở nhánh này: thiếu cờ đã bị 403,
        // có cờ thì rơi vào `quaCo`.
        console.warn(
          `[agent] PATCH nhan: thêm nhãn hệ thống ${JSON.stringify(them)} vào trang ${id} (nhãn cũ: ${JSON.stringify(nhanTruocGhi)}) bởi ${username}`,
        )
      }
    }
    return c.json({})
  })
}
