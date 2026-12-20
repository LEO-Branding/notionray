// src/ai/nguCanh.ts
//
// Thu ngữ cảnh cho AI chế độ "sinh": các block đứng TRƯỚC con trỏ, theo đúng
// thứ tự đọc của tài liệu. Hàm thuần, tách khỏi Editor.tsx để test được mà
// không cần dựng BlockNote thật — cùng lý do với `aiTrigger.ts`.
//
// KHÔNG import gì từ `sync/`/`collab/`: Editor.tsx nằm trên đồ thị bundle công
// khai và import file này tĩnh.

/** Hình dạng tối thiểu của một block mà phép duyệt này cần. */
interface BlockCoCon {
  id: string
  children?: BlockCoCon[]
}

/**
 * Các block đứng trước block `blockHienTaiId`, duyệt tiền thứ tự (cha trước
 * con) nên thứ tự trả về khớp thứ tự người đọc nhìn thấy. KHÔNG gồm chính
 * block đang đặt con trỏ, cũng không gồm con của nó.
 *
 * Phải đi SÂU vào `children`, không chỉ quét mảng cấp 1: với
 * `document.findIndex(b => b.id === id)`, khi con trỏ nằm trong danh sách
 * lồng hoặc trong ô bảng thì id không có ở cấp đó, `findIndex` trả `-1`, và
 * ngữ cảnh thành RỖNG **mà không báo gì**. Người dùng chỉ thấy AI viết lạc đề.
 *
 * Trả về mảng PHẲNG: `blocksToMarkdownLossy` chỉ cần văn bản, và giữ nguyên
 * cấu trúc lồng ở đây không làm ngữ cảnh tốt hơn.
 */
export function blocksTruocConTro<T extends BlockCoCon>(document: T[], blockHienTaiId: string): T[] {
  const truoc: T[] = []
  let daGap = false

  const duyet = (dsBlock: T[]): void => {
    for (const block of dsBlock) {
      if (daGap) return
      if (block.id === blockHienTaiId) {
        daGap = true
        return
      }
      truoc.push(block)
      if (block.children !== undefined) duyet(block.children as T[])
    }
  }
  duyet(document)

  // Không tìm thấy id là bất thường — id luôn tới từ `getTextCursorPosition`.
  // Khi đó vòng duyệt đi hết cây nên `truoc` thành TOÀN BỘ tài liệu, và đó là
  // hành vi mong muốn: ngữ cảnh hơi rộng thì AI vẫn viết được, còn rỗng thì
  // lặp lại đúng lỗi hàm này sinh ra để vá. Có test khoá điều đó.
  return truoc
}
