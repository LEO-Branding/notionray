import * as Y from 'yjs'
import type { CauHoiSnapshot } from './db.js'

/**
 * Trích câu hỏi `formQuestion` từ Y.Xml THÔ của một trang — server không có
 * `@blocknote/core` (xem docblock `pageIdTrongDoc` ở publicTree.ts).
 *
 * Hình dạng dây (đo bằng `blocksIntoFragment` thật):
 *   blockGroup > blockContainer{id} > formQuestion{data}
 * `id` của block nằm trên `blockContainer` CHA, nên khi gặp `formQuestion` phải
 * nhìn lên node cha. KHÔNG dùng `toString()` + regex: nó hạ `<formquestion>`.
 *
 * Luật parse `data` CHÉP từ `src/blocknote/blocks/form/formModel.ts`
 * (`parseQuestion`): khoan dung, kind lạ → 'text', scaleMax ngoài [2,10] → 5.
 * Cố ý chép chứ không import chéo — server không được kéo `src/`.
 */
const NODE_FORM_QUESTION = 'formQuestion'

export const MAX_KY_TU_TRA_LOI = 4000

type Kind = CauHoiSnapshot['kind']

const LA_KIEU_HOP_LE: Record<Kind, true> = {
  single: true, multi: true, text: true, select: true, number: true, date: true, scale: true, check: true,
}
/** Kind chỉ giữ ĐÚNG MỘT đáp án — chép `MOT_DAP_AN` client, cộng `text` (đường ghi client luôn 1 phần tử). */
const MOT_DAP_AN: Record<Kind, boolean> = {
  single: true, multi: false, text: true, select: true, number: true, date: true, scale: true, check: true,
}
const CO_LUA_CHON: Record<Kind, boolean> = {
  single: true, multi: true, select: true, text: false, number: false, date: false, scale: false, check: false,
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function asOptions(v: unknown): { id: string; label: string }[] {
  if (!Array.isArray(v)) return []
  const out: { id: string; label: string }[] = []
  for (const item of v) {
    if (item === null || typeof item !== 'object') continue
    const { id, label } = item as Record<string, unknown>
    if (typeof id !== 'string' || typeof label !== 'string') continue
    out.push({ id, label })
  }
  return out
}

/** High không có low theo sau, hoặc low không có high đứng trước — tương đương `toWellFormed()` (lib ES2023 chưa có). */
const SURROGATE_LE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/**
 * Chuẩn hoá chuỗi khách gửi trước khi vào Postgres: cột `text` từ chối NUL,
 * jsonb từ chối surrogate lẻ ("Unicode low surrogate must follow a high
 * surrogate") — cả hai lọt tới INSERT là 503 + `console.error` mỗi request,
 * tức khách vãng lai spam được log. Gọi SAU khi cắt độ dài: `slice` có thể
 * cắt đúng giữa một cặp surrogate (emoji) và tự tạo ra surrogate lẻ.
 */
export function lamSachChuoi(s: string): string {
  // eslint-disable-next-line no-control-regex -- lọc NUL là mục đích của dòng này
  return s.replace(/\u0000/g, '').replace(SURROGATE_LE, '\uFFFD')
}

/** Block vừa chèn bằng "+" mà chủ chưa soạn: `data: ''` — cùng luật `EMPTY_QUESTION` client. */
const cauHoiTrong = (blockId: string): CauHoiSnapshot => ({ blockId, key: '', prompt: '', kind: 'text', options: [], unit: '', scaleMax: 5, batBuoc: false })

/**
 * Mọi ca client `parseQuestion` trả `EMPTY_QUESTION` (`''`, JSON hỏng, không
 * phải object) đều thành câu text trống ở đây — client VẼ ô nhập text cho
 * những block đó, server mà bỏ chúng thì khách gõ vào là 400 `cau-hoi-la`, và
 * handler client lại gỡ câu trả lời khỏi nháp: mỗi lần gửi mất chữ một lần.
 * Chỉ `data` hỏng (không phải `''`) mới log — dạng object, CHỈ blockId,
 * nội dung của chủ không đổ vào log.
 */
function parseData(blockId: string, data: unknown): CauHoiSnapshot | null {
  if (typeof data !== 'string') return null
  if (data === '') return cauHoiTrong(blockId)
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    console.warn('[form] Block formQuestion có data hỏng, coi như câu trống.', { blockId })
    return cauHoiTrong(blockId)
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return cauHoiTrong(blockId)
  const r = raw as Record<string, unknown>
  // `Object.hasOwn`, KHÔNG `in`: `in` nhận cả prototype chain nên `kind:
  // 'constructor'` lọt qua thành kind lạ, `giaTriHopLe` rơi vào `default`.
  const kind: Kind = typeof r.kind === 'string' && Object.hasOwn(LA_KIEU_HOP_LE, r.kind) ? (r.kind as Kind) : 'text'
  const scaleMax =
    typeof r.scaleMax === 'number' && Number.isInteger(r.scaleMax) && r.scaleMax >= 2 && r.scaleMax <= 10
      ? r.scaleMax
      : 5
  return { blockId, key: asString(r.key), prompt: asString(r.prompt), kind, options: asOptions(r.options), unit: asString(r.unit), scaleMax, batBuoc: r.batBuoc === true }
}

export function trichCauHoi(doc: Y.Doc): CauHoiSnapshot[] {
  const out: CauHoiSnapshot[] = []
  const duyet = (node: Y.XmlFragment | Y.XmlElement): void => {
    node.forEach((child) => {
      if (!(child instanceof Y.XmlElement)) return
      if (child.nodeName === NODE_FORM_QUESTION && node instanceof Y.XmlElement) {
        const id = node.getAttribute('id')
        if (typeof id === 'string' && id !== '') {
          const ch = parseData(id, child.getAttribute('data'))
          // Chỉ `null` khi attribute `data` không phải chuỗi — không phải block hợp lệ.
          if (ch !== null) out.push(ch)
        }
      }
      duyet(child)
    })
  }
  duyet(doc.getXmlFragment('document-store'))
  return out
}

/** Bản nhận bytes — tự tạo/huỷ Y.Doc, cùng khuôn `pageIdDuocMention`. */
export function trichCauHoiTuBytes(bytes: Uint8Array): CauHoiSnapshot[] {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, bytes)
    return trichCauHoi(doc)
  } finally {
    doc.destroy()
  }
}

export type KetQuaKiemTraLoi =
  | { ok: true; traLoi: Record<string, string[]> }
  | { ok: false; ma: 'tra-loi-sai-dang' | 'cau-hoi-la' | 'tra-loi-sai'; blockId?: string }
  /** `blockId` = câu thiếu ĐẦU TIÊN (client cũ đọc), `blockIds` = đủ danh sách theo thứ tự tài liệu. */
  | { ok: false; ma: 'thieu-bat-buoc'; blockId: string; blockIds: string[] }

const NGAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function laNgayHopLe(s: string): boolean {
  const m = NGAY_RE.exec(s)
  if (m === null) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

function giaTriHopLe(ch: CauHoiSnapshot, v: string): boolean {
  switch (ch.kind) {
    case 'single':
    case 'multi':
    case 'select':
      return ch.options.some((o) => o.id === v)
    case 'number':
      return v.trim() !== '' && Number.isFinite(Number(v))
    case 'date':
      return laNgayHopLe(v)
    case 'scale': {
      if (!/^\d+$/.test(v)) return false
      const n = Number(v)
      return n >= 1 && n <= ch.scaleMax
    }
    case 'check':
      return v === '1'
    case 'text':
      return true
    default: {
      const _x: never = ch.kind
      return _x
    }
  }
}

/**
 * "Đã trả lời" — CHÉP luật `isAnswered` của `formModel.ts` (client): lựa chọn
 * phải trỏ option CÓ NHÃN; `check` chỉ '1'; `scale` trong 1..scaleMax;
 * text/number/date có phần tử khác rỗng. Giá trị vào đây đã qua `giaTriHopLe`,
 * nhưng vẫn kiểm đủ để hàm tự đứng vững (và để bảng test 8 kind có nghĩa).
 * Export chỉ để test đối chiếu bảng fixture chung `formCauHoi.fixture.json`
 * với client — không route nào gọi thẳng.
 */
export function daTraLoi(ch: CauHoiSnapshot, gia: readonly string[]): boolean {
  switch (ch.kind) {
    case 'single':
    case 'multi':
    case 'select': {
      const ids = new Set(ch.options.filter((o) => o.label.trim() !== '').map((o) => o.id))
      return gia.some((v) => ids.has(v))
    }
    case 'check':
      return gia[0] === '1'
    case 'scale': {
      const muc = gia[0]?.trim() ?? ''
      if (!/^\d+$/.test(muc)) return false
      const so = Number.parseInt(muc, 10)
      return so >= 1 && so <= ch.scaleMax
    }
    case 'text':
    case 'number':
    case 'date':
      return gia.some((v) => v.trim() !== '')
    default: {
      const _x: never = ch.kind
      return _x
    }
  }
}

/**
 * Kiểm `traLoi` của khách vãng lai theo câu hỏi hiện có. Mọi input là thù
 * địch: chỉ nhận `{ [blockId]: string[] }`, blockId phải có trong form (trừ
 * key mồ côi giá trị `[]` — bỏ qua), độ dài
 * theo `MOT_DAP_AN`, giá trị hợp kind, chuỗi CẮT ở MAX_KY_TU_TRA_LOI. Câu
 * `batBuoc` mà chưa trả lời (theo luật `daTraLoi`) → `thieu-bat-buoc`.
 */
export function kiemTraLoi(cauHoi: readonly CauHoiSnapshot[], traLoi: unknown): KetQuaKiemTraLoi {
  if (traLoi === null || typeof traLoi !== 'object' || Array.isArray(traLoi)) return { ok: false, ma: 'tra-loi-sai-dang' }
  const theoId = new Map(cauHoi.map((c) => [c.blockId, c]))
  const entries: Array<[string, string[]]> = []
  for (const [blockId, gia] of Object.entries(traLoi as Record<string, unknown>)) {
    const ch = theoId.get(blockId)
    if (!Array.isArray(gia) || !gia.every((g): g is string => typeof g === 'string')) return { ok: false, ma: 'tra-loi-sai', blockId }
    // Key mồ côi với giá trị `[]` = "không trả lời câu này" — chủ đã xoá câu đó
    // sau khi khách lưu nháp, hoặc khách gõ rồi xoá trắng. Bỏ qua thay vì chặn
    // cả lượt nộp; chỉ giá trị THẬT cho câu không tồn tại mới là `cau-hoi-la`.
    if (ch === undefined) {
      if (gia.length === 0) continue
      return { ok: false, ma: 'cau-hoi-la', blockId }
    }
    if (MOT_DAP_AN[ch.kind] && gia.length > 1) return { ok: false, ma: 'tra-loi-sai', blockId }
    if (CO_LUA_CHON[ch.kind] && new Set(gia).size !== gia.length) return { ok: false, ma: 'tra-loi-sai', blockId }
    const cat = gia.map((g) => lamSachChuoi(g.slice(0, MAX_KY_TU_TRA_LOI)))
    if (!cat.every((g) => giaTriHopLe(ch, g))) return { ok: false, ma: 'tra-loi-sai', blockId }
    entries.push([blockId, cat])
  }
  const traLoiSach = Object.fromEntries(entries)
  // Bắt buộc kiểm SAU mọi câu đã gửi (sai dạng báo trước thiếu),
  // duyệt theo THỨ TỰ TÀI LIỆU và gom ĐỦ câu thiếu: khách sửa một vòng thay
  // vì mỗi lần nộp biết thêm một câu.
  const thieu = cauHoi.filter((cau) => cau.batBuoc && !daTraLoi(cau, traLoiSach[cau.blockId] ?? [])).map((cau) => cau.blockId)
  if (thieu.length > 0) return { ok: false, ma: 'thieu-bat-buoc', blockId: thieu[0], blockIds: thieu }
  return { ok: true, traLoi: traLoiSach }
}
