import { docCayTrang, type PageNode } from './publicTree.js'

/**
 * Nguồn dữ liệu tối thiểu mà `docCay` cần — hẹp hơn `Db` để test dựng được fake
 * hai dòng, và để chỗ này không vô tình với tới phần còn lại của tầng DB.
 */
export interface NguonCay {
  fetchDocument(name: string): Promise<Uint8Array | null>
  fetchDocumentUpdatedAt(name: string): Promise<Date | null>
}

interface Muc {
  /** `updated_at` của hàng documents, tính bằng mili-giây. */
  moc: number
  cay: ReadonlyMap<string, PageNode>
}

/**
 * Trần số workspace doc giữ trong bộ nhớ. Mỗi owner một mục, và một cài đặt
 * thực tế có vài owner — 64 là rộng rãi. Có trần vì đây là bộ nhớ do request
 * KHÔNG auth điều khiển: thiếu trần thì một kẻ gọi lần lượt nhiều slug đủ để
 * bơm cache phình mãi.
 */
const TRAN_MUC = 64

const cache = new Map<string, Muc>()

/**
 * Cây trang của một workspace doc, decode LẠI chỉ khi doc thật sự đổi.
 *
 * Vì sao cần: route công khai `/p/:slug/:pageId` phải dựng cây để trả lời câu
 * hỏi quyền, mà `Y.applyUpdate` trên toàn bộ workspace doc là CPU đồng bộ —
 * nó block đúng cái event loop đang chạy WebSocket collab. Trước khi có chỗ
 * này, chỉ cần một slug công khai đã biết là ép được server decode workspace
 * doc không giới hạn: `GET /p/<slug>/<rác-bất-kỳ>` lặp lại, không cần đoán
 * trúng pageId nào, vì cây được dựng TRƯỚC khi biết pageId có hợp lệ không.
 * Chi phí mỗi request tỉ lệ kích thước workspace của nạn nhân, còn rate limit
 * thì đếm theo IP.
 *
 * Vì sao KHÔNG phải cache theo thời gian: cache dù 5s là 5s một trang vừa bị
 * kéo ra khỏi cây vẫn đọc được — mất quyền phải có hiệu lực tức thì. Khoá ở
 * đây là `updated_at`, nên bản cache chỉ sống đúng chừng nào doc chưa đổi:
 * không có cửa sổ lệch, chỉ có tiết kiệm.
 *
 * Đánh đổi đã biết: hai lần ghi rơi vào cùng một giá trị `updated_at` sẽ dùng
 * lại bản cũ. `now()` của Postgres lấy theo thời điểm bắt đầu transaction với
 * độ phân giải micro-giây, và mỗi lần `storeDocument` là một transaction riêng,
 * nên hai lần ghi trùng khít tới micro-giây là điều không dựng được trong thực
 * tế — nhưng nếu sau này có ai gộp nhiều lần ghi vào MỘT transaction thì ràng
 * buộc này gãy, và nó gãy im lặng.
 */
export async function docCay(
  db: NguonCay,
  docName: string,
): Promise<ReadonlyMap<string, PageNode>> {
  const updatedAt = await db.fetchDocumentUpdatedAt(docName)
  if (updatedAt === null) {
    // Doc biến mất (xoá tài khoản, dọn rác) — đừng để bản cây cũ sống tiếp.
    cache.delete(docName)
    return new Map()
  }
  const moc = updatedAt.getTime()
  const daCo = cache.get(docName)
  if (daCo !== undefined && daCo.moc === moc) return daCo.cay

  const data = await db.fetchDocument(docName)
  if (data === null) {
    cache.delete(docName)
    return new Map()
  }
  const cay = docCayTrang(data)
  // Map giữ thứ tự chèn: xoá trước rồi set lại đẩy mục này về cuối, nên mục bị
  // loại luôn là mục lâu được dùng nhất chứ không phải mục ghi vào sớm nhất.
  cache.delete(docName)
  if (cache.size >= TRAN_MUC) {
    const cuNhat = cache.keys().next()
    if (!cuNhat.done) cache.delete(cuNhat.value)
  }
  cache.set(docName, { moc, cay })
  return cay
}

/** Chỉ dùng cho test — mỗi ca phải bắt đầu từ cache sạch. */
export function xoaCacheCay(): void {
  cache.clear()
}
