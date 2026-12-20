// src/ai/seoTuAi.ts
//
// Đọc kết quả "Điền SEO" của AI thành `SeoBai`.
// Hàm thuần, khoan dung với hình dạng đầu ra của model: code fence, lời dẫn,
// khoá lạ, khoá sai kiểu — nhưng KHÔNG đoán mò: không có object JSON hợp lệ
// hoặc không còn trường nào sau khi lọc → `null`, caller báo lỗi và KHÔNG ghi
// gì vào `seo` (kết quả không parse được → baoLoi, không ghi).
//
// CHỈ Main/MenuAiBaiViet import file này (nó kéo `collab/baiBlog`) — Editor.tsx
// nằm trên bundle công khai, không được chạm.
//
// Phần đọc/lọc/cắt KHÔNG viết lại: `chuanHoaSeoNhap` đã là "cổng DUY NHẤT cho dữ
// liệu SEO đi vào từ ngoài" (parse khoan dung → ép trần → rỗng ruột thì bỏ).
// Kết quả AI cũng là dữ liệu từ ngoài; thứ duy nhất mới ở đây là gỡ code
// fence/lời dẫn quanh object JSON. Thêm trường SEO thứ năm thì chỉ sửa baiBlog.
import { chuanHoaSeoNhap, type SeoBai } from '../collab/baiBlog'

/** Chuỗi JSON của object cân bằng ngoặc bắt đầu tại `dau` (bỏ qua `{`/`}` nằm
 *  trong chuỗi JSON, tôn trọng `\"`). Model đôi khi trả hai object (bản nháp +
 *  bản chốt) — lấy `{` đầu tới `}` cuối thì JSON.parse hỏng và caller nhận
 *  null dù có kết quả tốt. Không có điểm đóng cân bằng → null:
 *  KHÔNG rơi về "`{` đầu → `}` cuối" vì mọi chuỗi mà quét cân bằng thất bại
 *  thì fallback đó cũng chỉ cho JSON hỏng (đã thử tìm ca ngược lại — không có),
 *  giữ fallback là giữ code chết không test được. */
function tachChuoiJson(text: string, dau: number): string | null {
  let sau = 0
  let trongChuoi = false
  let thoat = false
  for (let i = dau; i < text.length; i += 1) {
    const ch = text[i]
    if (trongChuoi) {
      if (thoat) thoat = false
      else if (ch === '\\') thoat = true
      else if (ch === '"') trongChuoi = false
      continue
    }
    if (ch === '"') trongChuoi = true
    else if (ch === '{') sau += 1
    else if (ch === '}') {
      sau -= 1
      if (sau === 0) return text.slice(dau, i + 1)
    }
  }
  return null
}

/** Thử LẦN LƯỢT từng `{` (không chỉ cái đầu): lời dẫn của model có thể chứa một
 *  nhóm `{}` cân bằng nhưng vô nghĩa (nhắc cú pháp, ví dụ `{mẫu}`) đứng trước
 *  JSON thật — cam kết ở nhóm đầu là trả null dù kết quả tốt nằm ngay sau.
 *  Nhóm hợp lệ đầu tiên (parse được và còn trường sau lọc) thắng. */
export function docSeoTuAi(text: string): SeoBai | null {
  for (let dau = text.indexOf('{'); dau !== -1; dau = text.indexOf('{', dau + 1)) {
    const json = tachChuoiJson(text, dau)
    if (json === null) continue
    const seo = chuanHoaSeoNhap(json)
    if (seo !== undefined) return seo
  }
  return null
}
