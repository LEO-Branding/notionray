// Logic điều phối tách khỏi thân `chinh()` của CLI (nhap-notion.ts) để test
// được mà không cần gọi mạng hay đọc đĩa thật.
import path from 'node:path'
import type { NutNotion } from './quet'
import type { ThamChieu } from './chuyenDoi'
import type { Ledger } from './dang'

/**
 * Khoá lưu trong `ledger.trang`. Notion xuất CẢ csv LẪN trang nội dung
 * (md/html) của một database dưới CÙNG MỘT `notionId` (đo thật: 5 cặp ở bản
 * export B, 1 cặp ở bản export A — vd `<id> = Danh ba.md + Danh ba_all.csv`).
 * Khoá bằng `notionId` trần khiến bản sinh sau ĐÈ MẤT bản sinh trước trong
 * ledger — phải khoá gộp cả `loai` để hai bản cùng tồn tại như hai
 * trang riêng, đúng quyết định "mỗi CSV là một trang bảng riêng".
 */
export function khoaTrang(notionId: string, loai: NutNotion['loai']): string {
  return `${notionId}:${loai}`
}

/**
 * Thứ tự ưu tiên khi phải đoán `loai` của một `chaNotionId` (chỉ có
 * `notionId` trần, `NutNotion` không giữ `loai` của CHA) trong lúc id đó bị
 * trùng giữa nhiều nút. `html`/`md` đứng trước `vatChua` rồi mới tới `csv` —
 * đo thật trên export B: cả 5 cặp id trùng đều có bản `html` làm cha của
 * 25-35 trang con, KHÔNG BAO GIỜ là `csv` khi có lựa chọn khác.
 *
 * Không loại HẲN `csv` khỏi danh sách, vì sẽ gây hồi quy:
 * đo được 7 thư mục ở export B mà file trang đi kèm CHỈ CÓ `.csv`, không hề
 * có `.html`/`.md` cùng id — bản csv CHÍNH LÀ trang duy nhất đại diện cho id
 * đó (không phải "html chưa tạo", mà "html chưa từng tồn tại"). Riêng
 * một database đã có 251 trang con — loại hẳn csv làm tối
 * thiểu 257 trang tra `parentId` ra `undefined`, bung lên gốc workspace.
 * Hai tình huống "csv là ứng viên DUY NHẤT" và "html/md tồn tại nhưng CHƯA
 * kịp tạo" KHÔNG THỂ phân biệt chỉ bằng cách nhìn `ledgerTrang` tại một thời
 * điểm — nên quy tắc phải nhất quán: còn ứng viên tốt hơn thì ưu tiên, hết
 * thì rơi về `csv` chứ không bỏ hẳn.
 */
const THU_TU_UU_TIEN_LOAI_CHA: readonly NutNotion['loai'][] = ['md', 'html', 'vatChua', 'csv']

/**
 * Suy ra `parentId` để gọi `taoTrang`, tra theo `chaNotionId` trong ledger.
 * `chaNotionId` là KHOÁ ĐỐI TƯỢNG THUẦN TUÝ, không phải đường dẫn — với thư
 * mục không hash (`Private & Shared` của bản export B, gánh 687/707 trang
 * HTML tức ~97% khối lượng), `quetThuMuc` gán id dạng `thu-muc:<đường dẫn
 * tương đối>` và id đó có thể chứa `/` khi lồng sâu (`thu-muc:Private &
 * Shared/Dự án A`). Hàm này KHÔNG được đụng vào hình dạng chuỗi đó — chỉ tra
 * thẳng, y hệt id 32-hex thông thường.
 */
export function layParentId(
  chaNotionId: string | undefined,
  ledgerTrang: Ledger['trang'],
): string | undefined {
  if (chaNotionId === undefined) return undefined
  for (const loai of THU_TU_UU_TIEN_LOAI_CHA) {
    const pageId = ledgerTrang[khoaTrang(chaNotionId, loai)]
    if (pageId !== undefined) return pageId
  }
  return undefined
}

/**
 * Cảnh báo khi trang có cha (`chaNotionId` khác `undefined`) nhưng cha CHƯA
 * có `pageId` trong ledger (cha lỗi ở lượt trước, hoặc lượt chạy trước dừng
 * giữa chừng) — trang vẫn được tạo (`taoTrang` không nhận `parentId`
 * `undefined` thì tạo ở gốc) nhưng KHÔNG được để lặng lẽ lẫn vào các trang
 * gốc hợp lệ khác (I3 — đợt ~690 trang mà cha hỏng thì cả nhánh bung ra gốc
 * không dấu vết).
 */
export function canhBaoChaThieu(
  n: Pick<NutNotion, 'ten' | 'duongDan' | 'chaNotionId'>,
  parentId: string | undefined,
): { nut: string; loi: string } | null {
  if (n.chaNotionId === undefined || parentId !== undefined) return null
  return {
    nut: n.duongDan === '' ? n.ten : n.duongDan,
    loi: `cha (notionId ${n.chaNotionId}) chưa có pageId trong ledger — trang bị tạo Ở GỐC thay vì đúng vị trí`,
  }
}

/**
 * Dựng bảng tra "đường dẫn tuyệt đối của file nguồn → khoá ledger", dùng ở
 * pha 5 để đổi link tương đối (`lienKet[].dich`) thành `?page=<pageId>`. Nút
 * `vatChua` (gồm cả id `thu-muc:...`) không có file thật (`duongDan === ''`)
 * nên KHÔNG được đưa vào bảng — Notion không sinh link trỏ thẳng vào thư
 * mục, đưa nhầm vào chỉ làm bảng tra sai lệch. Khoá theo `loai` CỦA CHÍNH
 * nút đó (không phải đoán như `layParentId`) — một link luôn trỏ tới một
 * FILE cụ thể có đuôi xác định, không mơ hồ như trường hợp cha.
 */
export function dungTraFileTheoDuongDan(danhSach: NutNotion[]): Map<string, string> {
  const bang = new Map<string, string>()
  for (const n of danhSach) {
    if (n.duongDan === '') continue
    bang.set(path.resolve(n.duongDan), khoaTrang(n.notionId, n.loai))
  }
  return bang
}

/**
 * Vá mọi link chéo trong MỘT markdown đã nhập xong: với mỗi `lienKet`, tra
 * file đích qua `traFile` rồi tra `pageId` qua `ledgerTrang`; thiếu một
 * trong hai bước thì giữ nguyên token đó.
 *
 * `hoanTat` = true khi KHÔNG CÒN link nào "còn thiếu nhưng có thể vá ở lượt
 * sau" — nơi gọi chỉ được đánh dấu trang là "đã vá xong" trong ledger khi
 * `hoanTat`: nếu chỉ cần `doi === true` (vá được MỘT link)
 * thì đã khoá vĩnh viễn — một trang có link tới B (đã tạo) và C (ngoài
 * `--gioi-han`, chưa tạo) vá được B rồi bị đánh dấu xong, nên link tới C
 * sẽ không bao giờ được vá dù C được tạo ở lượt sau.
 *
 * "Tra không ra" có HAI lý do khác bản chất, không được
 * gộp làm một:
 *   1. Đích KHÔNG có trong `traFile` (file không tồn tại trong bản export —
 *      đã bị xoá khỏi Notion, hoặc chưa bao giờ có). VĨNH VIỄN không vá
 *      được, không lượt chạy nào sau này sửa được — KHÔNG tính vào `thieu`.
 *   2. Đích CÓ trong `traFile` nhưng CHƯA có `pageId` trong `ledgerTrang`
 *      (trang thật sự tồn tại, chỉ là chưa tới lượt tạo, vd ngoài
 *      `--gioi-han`). Đây mới là thứ lượt sau có thể vá — tính vào `thieu`.
 * Gộp cả hai sẽ khiến một trang có ĐÚNG MỘT link hỏng vĩnh
 * viễn không bao giờ vào `vaLienKet`, dù phần còn lại đã vá xong hết — bị
 * `thayNoiDung` PUT lại vô ích ở MỌI lượt chạy sau.
 *
 * Vẫn TRẢ VỀ markdown đã vá phần tra được (không chờ đủ mới vá) — gọi lại
 * `thayNoiDung` nhiều lần là an toàn vì đây là PUT toàn văn, không phải
 * patch tăng dần.
 *
 * `khongTraDuoc`: link trỏ tới file không có trong
 * export (trang đã xoá khỏi Notion) phải GHI VÀO BÁO CÁO, không chỉ giữ
 * nguyên làm chữ lặng lẽ. Nếu nhánh 1 (`khoaDich ===
 * undefined`) chỉ `continue` thì không có lưới nào bắt được lỗi thật (vd 38
 * link chéo chết vì backslash escape) trong khi báo cáo vẫn ghi "Lỗi: 0".
 * Nơi gọi (`nhap-notion.ts`) chịu trách nhiệm ghi mảng này vào báo cáo JSON.
 */
export function vaLienKetMarkdown(
  markdown: string,
  lienKet: ThamChieu[],
  thuMuc: string,
  traFile: Map<string, string>,
  ledgerTrang: Ledger['trang'],
): { markdown: string; doi: boolean; hoanTat: boolean; khongTraDuoc: ThamChieu[] } {
  let moi = markdown
  let doi = false
  let thieu = false
  const khongTraDuoc: ThamChieu[] = []
  for (const lk of lienKet) {
    const khoaDich = traFile.get(path.resolve(thuMuc, lk.dich))
    if (khoaDich === undefined) { khongTraDuoc.push(lk); continue } // đích không có trong export — vĩnh viễn, không tính "còn thiếu"
    const pageIdDich = ledgerTrang[khoaDich]
    if (pageIdDich === undefined) { thieu = true; continue }
    moi = moi.split(`(${lk.token})`).join(`(?page=${pageIdDich})`)
    doi = true
  }
  return { markdown: moi, doi, hoanTat: !thieu, khongTraDuoc }
}

/**
 * 401 là lỗi TOÀN CỤC (khoá API sai/hết hạn) — phải dừng hẳn cả đợt thay vì
 * chỉ hỏng một trang rồi lặp vô ích tới 800 lần. `taiMediaVaThay` (pha 3) tự
 * ném lỗi có chuỗi "HTTP 401"; `taoTrang`/`thayNoiDung` (pha 4-5) ném đúng
 * field `error` mà bearer-auth middleware trả cho 401 — chuỗi 'unauthorized'
 * (xem server/src/app.ts).
 */
export function laLoiXacThuc(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e)
  return msg === 'unauthorized' || msg.includes('HTTP 401')
}

/**
 * `.env` có thể bọc giá trị bằng nháy đơn/kép (`NOTION_AGENT_KEY="abc"`) —
 * gỡ ra trước khi dùng làm khoá API. Không gỡ thì khoá kèm nháy gửi lên
 * server luôn sai (401), dừng cả đợt vì một lý do định dạng vớ vẩn chứ
 * không phải khoá thật sự hỏng. Chỉ gỡ khi nháy có mặt Ở CẢ HAI ĐẦU — một
 * dấu nháy mồ côi coi như PHẦN CỦA GIÁ TRỊ, tránh cắt nhầm khoá thật.
 */
export function goNhayBaoNgoai(gt: string): string {
  const t = gt.trim()
  const boc = t.length >= 2 && ((t[0] === '"' && t[t.length - 1] === '"') || (t[0] === "'" && t[t.length - 1] === "'"))
  return boc ? t.slice(1, -1) : t
}
