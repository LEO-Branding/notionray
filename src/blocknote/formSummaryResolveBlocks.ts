import { collectQuestions, type BlockLike } from './blocks/form/formCollect'
import {
  buildSummary,
  summaryToMarkdown,
  MARKDOWN_SUMMARY_SYMBOLS,
  type SummarySymbols,
} from './blocks/form/formSummaryText'
import { CHU_TONG_HOP_XUAT, type ChuTongHopForm } from './chuXuat'

function tieuDeCua(data: unknown, tieuDeMacDinh: string): string {
  if (typeof data !== 'string' || data === '') return tieuDeMacDinh
  try {
    const raw: unknown = JSON.parse(data)
    if (raw !== null && typeof raw === 'object' && 'title' in raw) {
      const title = (raw as { title: unknown }).title
      if (typeof title === 'string' && title.trim() !== '') return title
    }
  } catch {
    // Dữ liệu hỏng chỉ mất tiêu đề, không được làm hỏng cả lượt xuất.
  }
  return tieuDeMacDinh
}

function coKhoiTongHop(blocks: readonly BlockLike[]): boolean {
  return blocks.some(
    (block) =>
      block.type === 'formSummary' ||
      (block.children !== undefined && coKhoiTongHop(block.children)),
  )
}

/**
 * Đóng băng nội dung khối Tổng hợp vào prop `frozen`, trả bản SAO.
 *
 * `FormSummary` dựng nội dung bằng cách quét `editor.document`. Trên đường xuất
 * file, document đó là của `exportEditor` dùng chung — LUÔN một paragraph rỗng,
 * bất kể trang thật có bao nhiêu câu hỏi. Nên nội dung phải được tính ở đây,
 * từ chính mảng block đang xuất, rồi gắn vào prop để `toExternalHTML` và
 * mapping PDF đọc lại.
 *
 * Cùng khuôn với `resolveFormulasInBlocks`: tính ngoài, ghi vào bản sao, không
 * đụng tài liệu người dùng đang gõ.
 *
 * Phần ĐẾM/DANH SÁCH câu hỏi (`buildSummary(collectQuestions(...))`) là của cả
 * TRANG, tính một lần dùng chung cho mọi khối — mọi khối tổng hợp trên cùng
 * trang phải thấy cùng một tập câu hỏi. Nhưng TIÊU ĐỀ là của RIÊNG từng khối
 * (`FormSummary` đọc `props.data` của chính nó, không có khái niệm "tiêu đề cả
 * trang"), nên phải tính lại NGAY TẠI từng block gặp được trong `thay()`, dùng
 * `props.data` của chính block đó — không được tính một lần rồi dùng chung
 * (lỗi cũ: `.find()` chỉ vớt được khối `formSummary` ĐẦU TIÊN ở cấp gốc, làm
 * khối lồng trong `children` luôn rơi về tiêu đề mặc định, và nhiều khối trên
 * cùng trang bị đồng hoá thành một tiêu đề).
 *
 * `symbols` mặc định là Markdown — `markdownExport.ts` gọi hàm này KHÔNG
 * truyền tham số, hành vi giữ nguyên như trước khi có tham số. `pdfExport.tsx`
 * truyền `PLAIN_SUMMARY_SYMBOLS`: PDF không có bộ diễn dịch Markdown, in
 * nguyên ký hiệu `## `/`**`/`- `/`> ` ra file là lộ cú pháp của định dạng khác. `chu` mặc định là bộ chữ xuất tiếng Việt cố định; PDF truyền bộ
 * theo ngôn ngữ giao diện để không lẫn hai thứ tiếng. Xem `SummarySymbols` (`formSummaryText.ts`) — MỘT chỗ
 * duy nhất quyết định layout dòng, không phải một hàm dựng layout thứ hai.
 */
export function resolveSummariesInBlocks<T>(
  blocks: T[],
  symbols: SummarySymbols = MARKDOWN_SUMMARY_SYMBOLS,
  chu: ChuTongHopForm = CHU_TONG_HOP_XUAT,
): T[] {
  const danhSach = blocks as unknown as BlockLike[]
  if (!coKhoiTongHop(danhSach)) return blocks

  const noiDung = buildSummary(collectQuestions(danhSach), chu.cauTraLoi)

  const thay = (list: readonly BlockLike[]): BlockLike[] =>
    list.map((block) => {
      const children = block.children === undefined ? undefined : thay(block.children)
      if (block.type !== 'formSummary') {
        return children === block.children ? block : { ...block, children }
      }
      const frozen = summaryToMarkdown(noiDung, tieuDeCua(block.props?.data, chu.tieuDeMacDinh), symbols, chu)
      return { ...block, props: { ...(block.props ?? {}), frozen }, children }
    })

  return thay(danhSach) as unknown as T[]
}
