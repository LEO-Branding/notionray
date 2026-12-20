import { CAU_HINH_RONG, type CauHinhCot } from './cotModel'

/**
 * Cầu nối cấp module giữa React và plugin ProseMirror.
 *
 * VÌ SAO KHÔNG PHẢI PROP: `useCreateBlockNote` dựng extension đúng MỘT LẦN, còn
 * luật thì đổi lúc chạy (chủ trang sửa trong popover, hoặc máy khác sửa rồi CRDT
 * đồng bộ về). Cùng khuôn `setPageLinkContext` và `setHighlighterErrorHandler`
 * mà Editor đã dùng.
 *
 * Một biến toàn cục cho cả app là ĐỦ vì mỗi lúc chỉ có một trang đang mở; trang
 * công khai cũng vậy.
 */
let hienTai: CauHinhCot = CAU_HINH_RONG

export function setCauHinhCotContext(cauHinh: CauHinhCot | null): void {
  hienTai = cauHinh ?? CAU_HINH_RONG
}

export function getCauHinhCotContext(): CauHinhCot {
  return hienTai
}

/**
 * Danh sách tên cột đang có trên trang, do `cotDecorations` ghi mỗi lượt vẽ.
 *
 * VÌ SAO CẦN THÊM CẦU NỐI NÀY (không gộp vào panel qua props): panel cấu hình
 * luật sống ở `App.tsx`, nhưng `App.tsx` không cầm `editor` dưới bất
 * kỳ dạng nào (không ref, không state, không prop) — nên không có đường nào
 * khác để panel biết trang đang có những cột nào mà cảnh báo luật trỏ hụt.
 *
 * `null` nghĩa là "chưa biết" (chưa có editor nào chạy qua `cotDecorations`);
 * mảng rỗng nghĩa là "biết chắc trang không có cột nào". Vòng đời KHÁC với
 * `hienTai` ở trên: tên cột do plugin ghi mỗi lượt vẽ decoration, không phải
 * do React đẩy xuống, nên không dọn theo cleanup của effect luật.
 */
let tenCotHienTai: string[] | null = null

function cungNoiDung(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i])
}

/**
 * So NỘI DUNG với danh sách đang giữ, chỉ ghi tham chiếu MỚI khi thực sự khác.
 *
 * BẮT BUỘC, không phải tối ưu: `cotDecorations` gọi hàm này ở MỌI lượt vẽ
 * (mỗi `view.update()`), dựng một mảng MỚI mỗi lần dù nội dung không đổi. Nếu
 * phía đọc (panel cấu hình luật) dùng `useSyncExternalStore` để theo
 * dõi cầu nối này, một tham chiếu mới mỗi lượt gọi khiến React coi snapshot
 * "luôn đổi" và cảnh báo/lặp vô hạn ("The result of getSnapshot should be
 * cached"). Giữ nguyên tham chiếu cũ khi nội dung không đổi là điều kiện cần
 * để dùng an toàn với `useSyncExternalStore`.
 */
export function setTenCotHienTai(ten: string[] | null): void {
  if (ten !== null && tenCotHienTai !== null && cungNoiDung(ten, tenCotHienTai)) return
  tenCotHienTai = ten
}

export function getTenCotHienTai(): string[] | null {
  return tenCotHienTai
}
