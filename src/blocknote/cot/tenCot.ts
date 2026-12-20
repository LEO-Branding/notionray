/**
 * Nửa đầu của `chuanHoaTenCot`: trim + `normalize('NFC')`, GIỮ NGUYÊN hoa/
 * thường. Tách riêng cho `gomTenCot` (`cotExtension.ts`) — nơi liệt kê tên cột
 * CHO NGƯỜI DÙNG ĐỌC nên phải giữ đúng chữ họ gõ, nhưng vẫn cần chuẩn hoá dạng
 * Unicode để một tên cột đến từ hai nguồn (gõ tay NFC, dán từ macOS NFD) không
 * đếm thành hai mục trùng lặp.
 *
 * DÙNG CHUNG có chủ đích — một bản chuẩn hoá riêng của `gomTenCot` song song
 * với các bản khác là đúng cơ chế trôi lệch: `chuanHoaTenCot` đổi bước chuẩn hoá thì bản kia không đi theo. Đổi
 * hàm này thì `chuanHoaTenCot` VÀ `gomTenCot` đổi theo cùng lúc.
 */
export function chuanHoaDangUnicode(text: string): string {
  return text.trim().normalize('NFC')
}

/**
 * Phép chuẩn hoá tên cột — MỘT bản duy nhất cho mọi tầng so khớp.
 *
 * `normalize('NFC')` KHÔNG phải làm đẹp: tiếng Việt tồn tại ở cả NFC lẫn NFD
 * (chữ + dấu tổ hợp rời). Đã đo: "Hạng mục" dạng NFC là 8 điểm mã, dạng NFD là
 * 10 điểm mã, và `trim().toLowerCase()` KHÔNG làm hai chuỗi đó bằng nhau. Ô
 * nhập của panel nhận NFC (bàn phím Windows/Telex), còn ô bảng có thể mang NFD
 * nếu nội dung đến từ dán macOS hay từ tệp import. Thiếu bước này thì luật
 * không tô gì VÀ panel báo trỏ-hụt (`THONG_DIEP_KHONG_KHOP`) ngay cạnh đúng
 * cái bảng có cột đó — hai triệu chứng cùng một gốc, không lỗi, không log.
 *
 * `toLowerCase()` SAU `normalize` chứ không trước: thứ tự này giữ đúng cho các
 * cặp mà hạ chữ thường làm đổi số điểm mã, và cũng là thứ tự rẻ hơn (chuỗi đã
 * gom về dạng tổ hợp sẵn).
 *
 * DÙNG CHUNG có chủ đích: ba bản song song (`tinhMauO`, panel,
 * `gomTenCot`) chính là cơ chế trôi lệch — sửa một bản quên
 * hai bản kia thì hàm tô màu và cảnh báo của panel nói hai chuyện khác nhau.
 *
 * HỢP ĐỒNG RỘNG HƠN TÊN HÀM GỢI Ý: `tinhMauO.ts` cũng dùng CHÍNH hàm này để so
 * `luat.giaTri` với NỘI DUNG Ô cho hai phép `bang`/`chua` (xem `khop()` ở đó) —
 * không chỉ để so TÊN CỘT như tên hàm gợi ý. Đây là chỗ dễ bẫy: ai đó chỉnh
 * hàm cho mục đích so TÊN CỘT (vd. gộp khoảng trắng GIỮA chuỗi, bỏ dấu để khớp
 * lỏng hơn) sẽ ÂM THẦM đổi luôn kết quả mà luật tô màu `bang`/`chua` của MỌI
 * trang đang khớp — và không test nào trong `tenCot.test.ts` báo, vì file đó
 * chỉ nghĩ về tên cột. Muốn nới lỏng cách so khớp GIÁ TRỊ Ô thì phải tách một
 * hàm khác, không sửa thẳng đây.
 */
export function chuanHoaTenCot(text: string): TenCotChuanHoa {
  return chuanHoaDangUnicode(text).toLowerCase() as TenCotChuanHoa
}

/**
 * Chuỗi ĐÃ đi qua `chuanHoaTenCot`. Vẫn là `string` lúc chạy — nhãn chỉ tồn tại
 * ở tầng kiểu và biến mất sạch khi biên dịch.
 *
 * Có mặt để biến bất biến "luôn chuẩn hoá TRƯỚC khi so" từ kỷ luật thành ràng
 * buộc: nếu hàm trả `string` thì `luat.cot === cell.text` — hai chuỗi
 * THÔ — biên dịch sạch và im lặng trả sai với mọi cặp lệch hoa/thường hay lệch
 * NFC/NFD — một lớp lỗi đã gặp thật.
 *
 * Chiều ép là MỘT CHIỀU có chủ đích: `TenCotChuanHoa` dùng được ở mọi chỗ đòi
 * `string` (nó là subtype), nhưng `string` không lọt ngược vào chỗ đòi
 * `TenCotChuanHoa`. Nhờ vậy các hàm SO KHỚP đòi được đầu vào đã chuẩn hoá mà
 * không bắt phần còn lại của app phải bọc/ép kiểu gì thêm.
 *
 * GIỚI HẠN đã biết: `tinhMauO` dùng CHÍNH `chuanHoaTenCot` để so `luat.giaTri`
 * với NỘI DUNG Ô (xem `khop()` ở đó và docblock của `chuanHoaTenCot`), nên giá
 * trị ô cũng mang nhãn này. Brand vì thế chặn được "thô lẫn vào đã chuẩn hoá",
 * KHÔNG chặn được "giá trị ô lẫn vào tên cột" — hai thứ đó cùng một phép chuẩn
 * hoá nên cùng một nhãn. Tách nhãn thì phải tách luôn phép chuẩn hoá, và đó
 * chính là bản song song thứ tư mà docblock kia vừa lập luận là không nên có.
 */
export type TenCotChuanHoa = string & { readonly __tenCotChuanHoa: unique symbol }

/**
 * So bằng hai chuỗi ĐÃ chuẩn hoá. Chỉ là `a === b`, và đó là toàn bộ phần thân
 * — giá trị nằm ở CHỮ KÝ.
 *
 * Bắt buộc phải là HÀM, không được để `===` trần, vì `===` là chỗ brand KHÔNG
 * có răng: `TenCotChuanHoa` là subtype của `string`, nên `tenDaChuanHoa ===
 * chuoiTho` luôn có overlap và `tsc` cho qua. Đã đo bằng đột biến — thay
 * `chuanHoaTenCot(luat.cot)` bằng `luat.cot` trần ở CẢ `tinhMauO` lẫn
 * `luaChonCot` mà `tsc` vẫn exit 0, tức là chỉ khai brand thôi thì đúng ca lỗi
 * `luat.cot === cell.text` vẫn lọt y như cũ.
 *
 * Tham số là VỊ TRÍ mà `tsc` ép được. Qua hàm này, quên một lượt chuẩn hoá ở
 * một trong hai vế là lỗi biên dịch tại chính dòng viết sai.
 *
 * Tên "sau chuẩn hoá" chứ không "tên cột": `tinhMauO` dùng cùng phép chuẩn hoá
 * để so `luat.giaTri` với nội dung ô (xem `khop()` ở đó), nên hàm này phục vụ
 * cả hai — đặt tên hẹp hơn sẽ đẩy chỗ kia sang một bản song song thứ hai, thứ
 * mà cả file này đang cố không có.
 */
export function bangSauChuanHoa(a: TenCotChuanHoa, b: TenCotChuanHoa): boolean {
  return a === b
}
